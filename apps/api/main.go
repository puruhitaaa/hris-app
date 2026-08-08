package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hris-app/api/internal/config"
	"github.com/hris-app/api/internal/migrate"
	"github.com/hris-app/api/internal/repository"
	"github.com/hris-app/api/internal/server"
)

func main() {
	migrateFlag := flag.Bool("migrate", false, "run database migrations then exit")
	healthcheckFlag := flag.Bool("healthcheck", false, "check database connectivity then exit")
	flag.Parse()

	level := slog.LevelInfo
	if os.Getenv("LOG_LEVEL") == "debug" {
		level = slog.LevelDebug
	}
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: level,
	})))

	cfg := config.Load()
	slog.Info("server starting", "port", cfg.Port, "env", os.Getenv("APP_ENV"))

	poolCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		slog.Error("failed to parse database config", "error", err)
		os.Exit(1)
	}
	poolCfg.MaxConns = getEnvInt("DB_MAX_CONNS", 10)
	poolCfg.MinConns = getEnvInt("DB_MIN_CONNS", 2)
	poolCfg.MaxConnLifetime = getEnvDuration("DB_MAX_CONN_LIFETIME", time.Hour)
	poolCfg.MaxConnIdleTime = getEnvDuration("DB_MAX_CONN_IDLE_TIME", 30*time.Minute)
	poolCfg.HealthCheckPeriod = getEnvDuration("DB_HEALTH_CHECK_PERIOD", time.Minute)

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		slog.Error("connect database", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		slog.Error("ping database", "err", err)
		os.Exit(1)
	}

	if *healthcheckFlag {
		return
	}

	if cfg.MigrateOnStartup || *migrateFlag {
		slog.Info("running migrations")
		if err := migrate.Run(cfg.DatabaseURL); err != nil {
			slog.Error("migration failed", "error", err)
			os.Exit(1)
		}
		slog.Info("migrations complete")
		if *migrateFlag {
			pool.Close()
			return
		}
	}

	users := repository.NewUserRepository(pool)
	refreshTokens := repository.NewRefreshTokenRepository(pool)
	employees := repository.NewEmployeeRepository(pool)
	orgs := repository.NewOrgUnitRepository(pool)
	shifts := repository.NewShiftRepository(pool)
	competencies := repository.NewCompetencyRepository(pool)
	leaves := repository.NewLeaveRepository(pool)
	attendance := repository.NewAttendanceRepository(pool)
	movements := repository.NewMovementRepository(pool)
	payroll := repository.NewPayrollRepository(pool)
	audits := repository.NewAuditRepository(pool)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           server.New(pool, users, refreshTokens, employees, orgs, shifts, competencies, leaves, attendance, movements, payroll, audits, cfg.JWTSecret, cfg.BootstrapSecret, cfg.AccessTokenExpiry, cfg.RefreshTokenExpiry),
		ErrorLog:          slog.NewLogLogger(slog.Default().Handler(), slog.LevelError),
		ReadTimeout:       15 * time.Second,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    1 << 20, // 1MB
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("server listening", "addr", srv.Addr)
		errCh <- srv.ListenAndServe()
	}()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	select {
	case <-ctx.Done():
		slog.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			slog.Error("shutdown error", "err", err)
			os.Exit(1)
		}
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server error", "err", err)
			os.Exit(1)
		}
	}
}

func getEnvInt(key string, defaultVal int32) int32 {
	if v := os.Getenv(key); v != "" {
		var n int32
		if _, err := fmt.Sscanf(v, "%d", &n); err == nil {
			return n
		}
	}
	return defaultVal
}

func getEnvDuration(key string, defaultVal time.Duration) time.Duration {
	if v := os.Getenv(key); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return defaultVal
}
