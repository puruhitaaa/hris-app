package middleware

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"

	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/hris-app/api/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

type contextKey int

const (
	UserIDKey contextKey = iota
	RoleKey
)

const maxTokenLifetime = 24 * time.Hour

func writeMiddlewareError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func JWT(secret string, db *pgxpool.Pool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			requestID := chimiddleware.GetReqID(r.Context())
			header := r.Header.Get("Authorization")
			token, ok := strings.CutPrefix(header, "Bearer ")
			if !ok || token == "" {
				slog.Warn("jwt validation failed", "error", "missing or malformed authorization header", "request_id", requestID, "remote_addr", r.RemoteAddr, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "missing or malformed authorization header")
				return
			}
			claims, err := auth.ValidateToken(token, secret)
			if err != nil || claims.ExpiresAt == nil || claims.ExpiresAt.After(time.Now().Add(maxTokenLifetime)) {
				slog.Warn("jwt validation failed", "error", err, "request_id", requestID, "remote_addr", r.RemoteAddr, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "invalid or expired token")
				return
			}
			if !validRoles[claims.Role] {
				slog.Warn("jwt validation failed", "error", "invalid role", "request_id", requestID, "remote_addr", r.RemoteAddr, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "invalid token")
				return
			}

			// Check current user state.
			ctx := r.Context()
			var isActive bool
			var currentVersion int
			var currentRole string
			err = db.QueryRow(ctx,
				`SELECT is_active, token_version, role FROM users WHERE id = $1`,
				claims.UserID,
			).Scan(&isActive, &currentVersion, &currentRole)
			if err != nil {
				slog.Warn("jwt validation failed", "error", err, "request_id", requestID, "remote_addr", r.RemoteAddr, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "invalid token")
				return
			}
			if !isActive {
				slog.Warn("jwt validation failed", "error", "account deactivated", "request_id", requestID, "remote_addr", r.RemoteAddr, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "account deactivated")
				return
			}
			if currentVersion != claims.TokenVersion {
				slog.Warn("jwt validation failed", "error", "token revoked", "request_id", requestID, "remote_addr", r.RemoteAddr, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "token revoked")
				return
			}
			if !validRoles[currentRole] {
				slog.Warn("jwt validation failed", "error", "invalid role", "request_id", requestID, "remote_addr", r.RemoteAddr, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "invalid token")
				return
			}
			ctx = context.WithValue(ctx, UserIDKey, claims.UserID)
			ctx = context.WithValue(ctx, RoleKey, currentRole)
			// Keep the context visible to outer middleware such as requestLogger.
			*r = *r.WithContext(ctx)
			next.ServeHTTP(w, r)
		})
	}
}

func UserID(ctx context.Context) (string, bool) {
	id, ok := ctx.Value(UserIDKey).(string)
	return id, ok
}

func UserRole(ctx context.Context) (string, bool) {
	role, ok := ctx.Value(RoleKey).(string)
	return role, ok
}
