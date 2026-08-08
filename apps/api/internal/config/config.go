package config

import (
	"log"
	"os"
	"strings"
	"time"
)

type Config struct {
	DatabaseURL        string
	JWTSecret          string
	BootstrapSecret    string
	MigrateOnStartup   bool
	Port               string
	AccessTokenExpiry  time.Duration
	RefreshTokenExpiry time.Duration
}

func Load() Config {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		if strings.EqualFold(os.Getenv("APP_ENV"), "production") {
			log.Fatal("DATABASE_URL environment variable is required in production")
		}
		databaseURL = "postgres://postgres:postgres@localhost:5432/hris"
		log.Printf("warning: DATABASE_URL is not set; using default development database")
	}

	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		log.Fatal("JWT_SECRET environment variable is required (>= 32 bytes)")
	}
	if len(secret) < 32 || isPlaceholderSecret(secret) {
		log.Fatal("JWT_SECRET must be at least 32 bytes for HS256 security")
	}

	return Config{
		DatabaseURL:        databaseURL,
		JWTSecret:          secret,
		BootstrapSecret:    os.Getenv("BOOTSTRAP_SECRET"),
		MigrateOnStartup:   getEnv("MIGRATE_ON_STARTUP", "true") == "true",
		Port:               getEnv("PORT", "8080"),
		AccessTokenExpiry:  getDuration("ACCESS_TOKEN_EXPIRY", 15*time.Minute),
		RefreshTokenExpiry: getDuration("REFRESH_TOKEN_EXPIRY", 7*24*time.Hour),
	}
}

func isPlaceholderSecret(secret string) bool {
	for _, placeholder := range []string{"change-me", "secret", "test-secret-for-ci"} {
		if strings.EqualFold(secret, placeholder) {
			return true
		}
	}
	return false
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getDuration(key string, fallback time.Duration) time.Duration {
	if v := os.Getenv(key); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return fallback
}
