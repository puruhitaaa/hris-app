package handler

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/hris-app/api/internal/middleware"
)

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
