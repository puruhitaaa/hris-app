package main

import (
	"context"
	"errors"
	"log"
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
	level := slog.LevelInfo
	if os.Getenv("LOG_LEVEL") == "debug" {
		level = slog.LevelDebug
	}
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: level,
	})))

	// ponytail: subcommand mode for docker healthcheck; add when CLI flags are needed.
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		cfg := config.Load()
		resp, err := http.Get("http://localhost:" + cfg.Port + "/health")
		if err != nil || resp.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		resp.Body.Close()
		os.Exit(0)
	}

	cfg := config.Load()
	slog.Info("server starting", "port", cfg.Port, "env", os.Getenv("APP_ENV"))

	pool, err := pgxpool.New(context.Background(), cfg.DatabaseURL)
	if err != nil {
		slog.Error("connect database", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	if err := pool.Ping(context.Background()); err != nil {
		slog.Error("ping database", "err", err)
		os.Exit(1)
	}

	if err := migrate.Run(cfg.DatabaseURL); err != nil {
		slog.Error("run migrations", "err", err)
		os.Exit(1)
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
		Handler:           server.New(pool, users, refreshTokens, employees, orgs, shifts, competencies, leaves, attendance, movements, payroll, audits, cfg.JWTSecret, cfg.AccessTokenExpiry, cfg.RefreshTokenExpiry),
		ErrorLog:          log.New(os.Stderr, "", 0),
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
