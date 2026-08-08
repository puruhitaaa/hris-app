package config

import (
	"log"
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
	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		log.Fatal("JWT_SECRET environment variable is required (>= 32 bytes)")
	}
	if len(secret) < 32 {
		log.Fatal("JWT_SECRET must be at least 32 bytes for HS256 security")
	}

	return Config{
		DatabaseURL:        getEnv("DATABASE_URL", "postgres://postgres:postgres@localhost:5432/hris"),
		JWTSecret:          secret,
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
