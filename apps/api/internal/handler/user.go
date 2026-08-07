package handler

import (
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"github.com/hris-app/api/internal/auth"
	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
	"net/http"
	"strconv"
)

type UserHandler struct {
	users *repository.UserRepository
	audit *repository.AuditRepository
}

func NewUserHandler(u *repository.UserRepository, a *repository.AuditRepository) *UserHandler {
	return &UserHandler{users: u, audit: a}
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
	h.audit.Log(r.Context(), getUserID(r), "create", "user", u.ID, nil, nil)
	writeJSON(w, 201, model.AppUser{ID: u.ID, Email: u.Email, Role: u.Role, IsActive: u.IsActive})
}
func (h *UserHandler) Role(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Role string `json:"role"`
	}
	json.NewDecoder(r.Body).Decode(&v)
	o, e := h.users.UpdateRole(r.Context(), chi.URLParam(r, "id"), v.Role)
	if e != nil {
		writeError(w, 400, "could not change role")
		return
	}
	h.audit.Log(r.Context(), getUserID(r), "update", "user", o.ID, nil, map[string]any{"role": o.Role})
	writeJSON(w, 200, o)
}
func (h *UserHandler) Status(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Active bool `json:"is_active"`
	}
	json.NewDecoder(r.Body).Decode(&v)
	o, e := h.users.UpdateStatus(r.Context(), chi.URLParam(r, "id"), v.Active)
	if e != nil {
		writeError(w, 400, "could not update status")
		return
	}
	h.audit.Log(r.Context(), getUserID(r), "update", "user", o.ID, nil, map[string]any{"is_active": o.IsActive})
	writeJSON(w, 200, o)
}
func (h *UserHandler) Reset(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Password string `json:"password"`
	}
	json.NewDecoder(r.Body).Decode(&v)
	if v.Password == "" {
		v.Password = "ChangeMe123!"
	}
	hash, e := auth.HashPassword(v.Password)
	if e != nil || h.users.UpdatePassword(r.Context(), chi.URLParam(r, "id"), hash) != nil {
		writeError(w, 400, "could not reset password")
		return
	}
	h.audit.Log(r.Context(), getUserID(r), "reset_password", "user", chi.URLParam(r, "id"), nil, nil)
	writeJSON(w, 200, map[string]string{"password": v.Password})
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
	if e != nil || h.users.UpdatePassword(r.Context(), u.ID, hash) != nil {
		writeError(w, 500, "could not change password")
		return
	}
	h.audit.Log(r.Context(), u.ID, "change_password", "user", u.ID, nil, nil)
	w.WriteHeader(http.StatusNoContent)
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

var _ = strconv.Itoa
