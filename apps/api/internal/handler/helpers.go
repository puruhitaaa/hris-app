package handler

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"

	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/hris-app/api/internal/middleware"
)

func logInternalError(r *http.Request, op string, err error) {
	requestID := chimiddleware.GetReqID(r.Context())
	userID, _ := middleware.UserID(r.Context())
	slog.Error("internal error",
		"op", op,
		"error", err,
		"request_id", requestID,
		"user_id", userID,
		"method", r.Method,
		"path", r.URL.Path,
	)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func parsePagination(r *http.Request) (limit, offset int) {
	limit = 20
	page := 1
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			limit = n
		}
	}
	if v := r.URL.Query().Get("page"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			page = n
		}
	}
	if limit > 100 {
		limit = 100
	}
	if limit <= 0 {
		limit = 20
	}
	offset = (page - 1) * limit
	return
}

func getUserID(r *http.Request) string {
	id, _ := middleware.UserID(r.Context())
	return id
}

func getUserRole(r *http.Request) string {
	role, _ := middleware.UserRole(r.Context())
	return role
}
