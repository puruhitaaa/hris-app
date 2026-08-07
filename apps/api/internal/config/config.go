package config

import (
	"os"
	"time"
)

type Config struct {
	DatabaseURL        string
	JWTSecret          string
	Port               string
	AccessTokenExpiry  time.Duration
	RefreshTokenExpiry time.Duration
}

func Load() Config {
	return Config{
		DatabaseURL:        getEnv("DATABASE_URL", "postgres://postgres:postgres@localhost:5432/hris"),
		JWTSecret:          getEnv("JWT_SECRET", "dev-secret-change-in-production"),
		Port:               getEnv("PORT", "8080"),
		AccessTokenExpiry:  getDuration("ACCESS_TOKEN_EXPIRY", 15*time.Minute),
		RefreshTokenExpiry: getDuration("REFRESH_TOKEN_EXPIRY", 7*24*time.Hour),
	}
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
