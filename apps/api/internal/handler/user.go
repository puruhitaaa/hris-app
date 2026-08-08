package handler

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/hris-app/api/internal/auth"
	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
	"github.com/jackc/pgx/v5"
)

type UserHandler struct {
	users         *repository.UserRepository
	audit         *repository.AuditRepository
	refreshTokens *repository.RefreshTokenRepository
}

func NewUserHandler(u *repository.UserRepository, a *repository.AuditRepository, refreshTokens *repository.RefreshTokenRepository) *UserHandler {
	return &UserHandler{users: u, audit: a, refreshTokens: refreshTokens}
}
func (h *UserHandler) List(w http.ResponseWriter, r *http.Request) {
	v, e := h.users.List(r.Context())
	if e != nil {
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *UserHandler) Create(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Role     string `json:"role"`
	}
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.Email == "" || v.Password == "" {
		writeError(w, 400, "email and password required")
		return
	}
	hash, e := auth.HashPassword(v.Password)
	if e != nil {
		writeError(w, 500, "internal error")
		return
	}
	u, e := h.users.CreateWithRole(r.Context(), v.Email, hash, v.Role)
	if e != nil {
		writeError(w, 400, "could not create user")
		return
	}
	logAudit(r.Context(), h.audit, "create", "user", u.ID, getUserID(r), auditIP(r), nil, map[string]any{"email": u.Email, "role": u.Role, "is_active": u.IsActive}, nil)
	writeJSON(w, 201, model.AppUser{ID: u.ID, Email: u.Email, Role: u.Role, IsActive: u.IsActive})
}
func (h *UserHandler) Role(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Role string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		writeError(w, 400, "could not change role")
		return
	}
	id := chi.URLParam(r, "id")
	old, e := h.users.FindByID(r.Context(), id)
	if e != nil {
		if errors.Is(e, pgx.ErrNoRows) {
			writeError(w, 404, "user not found")
			return
		}
		writeError(w, 400, "could not change role")
		return
	}
	o, e := h.users.UpdateRole(r.Context(), id, v.Role)
	if e != nil {
		if errors.Is(e, pgx.ErrNoRows) {
			writeError(w, 404, "user not found")
			return
		}
		writeError(w, 400, "could not change role")
		return
	}
	if e = h.users.IncrementTokenVersion(r.Context(), o.ID); e != nil {
		writeError(w, 500, "could not change role")
		return
	}
	logAudit(r.Context(), h.audit, "update-role", "user", o.ID, getUserID(r), auditIP(r), map[string]any{"role": old.Role}, map[string]any{"role": o.Role}, nil)
	writeJSON(w, 200, o)
}
func (h *UserHandler) Status(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Active bool `json:"is_active"`
	}
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		writeError(w, 400, "could not update status")
		return
	}
	id := chi.URLParam(r, "id")
	old, e := h.users.FindByID(r.Context(), id)
	if e != nil {
		if errors.Is(e, pgx.ErrNoRows) {
			writeError(w, 404, "user not found")
			return
		}
		writeError(w, 400, "could not update status")
		return
	}
	o, e := h.users.UpdateStatus(r.Context(), id, v.Active)
	if e != nil {
		if errors.Is(e, pgx.ErrNoRows) {
			writeError(w, 404, "user not found")
			return
		}
		writeError(w, 400, "could not update status")
		return
	}
	if e = h.users.IncrementTokenVersion(r.Context(), o.ID); e != nil {
		writeError(w, 500, "could not update status")
		return
	}
	logAudit(r.Context(), h.audit, "update-status", "user", o.ID, getUserID(r), auditIP(r), map[string]any{"is_active": old.IsActive}, map[string]any{"is_active": o.IsActive}, nil)
	writeJSON(w, 200, o)
}
func (h *UserHandler) Reset(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		writeError(w, 400, "could not reset password")
		return
	}
	id := chi.URLParam(r, "id")
	if _, e := h.users.FindByID(r.Context(), id); e != nil {
		if errors.Is(e, pgx.ErrNoRows) {
			writeError(w, 404, "user not found")
			return
		}
		writeError(w, 400, "could not reset password")
		return
	}
	generated := v.Password == ""
	if generated {
		var err error
		v.Password, err = randomPassword()
		if err != nil {
			writeError(w, 500, "could not reset password")
			return
		}
	}
	hash, e := auth.HashPassword(v.Password)
	if e != nil || h.users.SetPassword(r.Context(), id, hash) != nil {
		writeError(w, 400, "could not reset password")
		return
	}
	if e := h.users.IncrementTokenVersion(r.Context(), id); e != nil {
		writeError(w, 500, "could not reset password")
		return
	}
	if e := h.refreshTokens.DeleteByUserID(r.Context(), id); e != nil {
		writeError(w, 500, "could not reset password")
		return
	}
	logAudit(r.Context(), h.audit, "reset-password", "user", id, getUserID(r), auditIP(r), nil, map[string]any{"password_reset": true}, nil)
	if generated {
		writeJSON(w, 200, map[string]string{"password": v.Password})
		return
	}
	writeJSON(w, 200, map[string]string{"message": "password reset successfully"})
}
func (h *UserHandler) Password(w http.ResponseWriter, r *http.Request) {
	var v struct {
		OldPassword string `json:"old_password"`
		NewPassword string `json:"new_password"`
	}
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.OldPassword == "" || v.NewPassword == "" {
		writeError(w, 400, "old_password and new_password required")
		return
	}
	u, e := h.users.FindByID(r.Context(), getUserID(r))
	if e != nil || !auth.CheckPassword(v.OldPassword, u.PasswordHash) {
		writeError(w, 401, "invalid password")
		return
	}
	hash, e := auth.HashPassword(v.NewPassword)
	if e != nil || h.users.SetPassword(r.Context(), u.ID, hash) != nil {
		writeError(w, 500, "could not change password")
		return
	}
	if e := h.users.IncrementTokenVersion(r.Context(), u.ID); e != nil {
		writeError(w, 500, "could not change password")
		return
	}
	if e := h.refreshTokens.DeleteByUserID(r.Context(), u.ID); e != nil {
		writeError(w, 500, "could not change password")
		return
	}
	logAudit(r.Context(), h.audit, "change-password", "user", u.ID, u.ID, auditIP(r), nil, map[string]any{"password_changed": true}, nil)
	w.WriteHeader(http.StatusNoContent)
}

const passwordAlphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"

func randomPassword() (string, error) {
	password := make([]byte, 16)
	max := big.NewInt(int64(len(passwordAlphabet)))
	for i := range password {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			return "", err
		}
		password[i] = passwordAlphabet[n.Int64()]
	}
	return string(password), nil
}
func (h *UserHandler) Audit(w http.ResponseWriter, r *http.Request) {
	limit, offset := parsePagination(r)
	v, e := h.audit.List(r.Context(), r.URL.Query().Get("user_id"), r.URL.Query().Get("action"), r.URL.Query().Get("entity_type"), r.URL.Query().Get("start_date"), r.URL.Query().Get("end_date"), limit, offset)
	if e != nil {
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
