package middleware

import (
	"log/slog"
	"net/http"
	"strings"

	chimiddleware "github.com/go-chi/chi/v5/middleware"
)

var validRoles = map[string]bool{"admin": true, "hr": true, "manager": true, "employee": true}

func RequireRole(roles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			role, ok := UserRole(r.Context())
			userID, _ := UserID(r.Context())
			requestID := chimiddleware.GetReqID(r.Context())
			required := strings.Join(roles, ",")
			if !ok {
				slog.Warn("authorization denied", "user_id", userID, "required_role", required, "actual_role", role, "request_id", requestID, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusUnauthorized, "unauthorized")
				return
			}
			if !validRoles[role] {
				slog.Warn("authorization denied", "user_id", userID, "required_role", required, "actual_role", role, "request_id", requestID, "method", r.Method, "path", r.URL.Path)
				writeMiddlewareError(w, http.StatusForbidden, "invalid role")
				return
			}
			for _, allowed := range roles {
				if strings.EqualFold(role, allowed) {
					next.ServeHTTP(w, r)
					return
				}
			}
			slog.Warn("authorization denied", "user_id", userID, "required_role", required, "actual_role", role, "request_id", requestID, "method", r.Method, "path", r.URL.Path)
			writeMiddlewareError(w, http.StatusForbidden, "forbidden")
		})
	}
}
