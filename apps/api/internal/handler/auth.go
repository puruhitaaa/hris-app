package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/hris-app/api/internal/auth"
	"github.com/hris-app/api/internal/repository"
)

type AuthHandler struct {
	users         *repository.UserRepository
	refreshTokens *repository.RefreshTokenRepository
	secret        string
	accessExpiry  time.Duration
	refreshExpiry time.Duration
}

func NewAuthHandler(users *repository.UserRepository, refreshTokens *repository.RefreshTokenRepository, secret string, accessExpiry, refreshExpiry time.Duration) *AuthHandler {
	return &AuthHandler{users: users, refreshTokens: refreshTokens, secret: secret, accessExpiry: accessExpiry, refreshExpiry: refreshExpiry}
}

type credentialsRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type tokenResponse struct {
	AccessToken  string     `json:"access_token"`
	RefreshToken string     `json:"refresh_token,omitempty"`
	User         *tokenUser `json:"user,omitempty"`
}

type tokenUser struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Role  string `json:"role"`
}

func (h *AuthHandler) issueTokens(w http.ResponseWriter, r *http.Request, userID, email, role string, status int) {
	if role == "" {
		var err error
		role, err = h.users.GetRole(r.Context(), userID)
		if err != nil {
			slog.Error("get user role", "err", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
	}
	access, err := auth.GenerateAccessToken(userID, role, h.secret, h.accessExpiry)
	if err != nil {
		slog.Error("generate access token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	refresh, err := auth.GenerateRefreshToken(userID, h.secret, h.refreshExpiry)
	if err != nil {
		slog.Error("generate refresh token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if err := h.refreshTokens.Create(r.Context(), userID, refresh, time.Now().Add(h.refreshExpiry)); err != nil {
		slog.Error("store refresh token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, status, tokenResponse{
		AccessToken:  access,
		RefreshToken: refresh,
		User:         &tokenUser{ID: userID, Email: email, Role: role},
	})
}

func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	var req credentialsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Email == "" || req.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}
	// ponytail: no password max-length check; bcrypt truncates at 72 bytes. Add when threat model warrants it.
	// ponytail: no email format validation; add when user-facing error messages needed.
	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	user, err := h.users.CreateWithRole(r.Context(), req.Email, hash, "employee")
	if err != nil {
		// ponytail: treat all create errors as conflict-ish 400; check pg unique-violation code 23505 for precise 409 when needed.
		writeError(w, http.StatusBadRequest, "could not create user")
		return
	}
	h.issueTokens(w, r, user.ID, user.Email, user.Role, http.StatusCreated)
}

func (h *AuthHandler) Bootstrap(w http.ResponseWriter, r *http.Request) {
	var req credentialsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Email == "" || req.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}

	hasAdmin, err := h.users.HasAdmin(r.Context())
	if err != nil {
		slog.Error("check admin user", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if hasAdmin {
		writeError(w, http.StatusForbidden, "admin already exists")
		return
	}

	user, err := h.users.FindByEmail(r.Context(), req.Email)
	if errors.Is(err, pgx.ErrNoRows) {
		hash, hashErr := auth.HashPassword(req.Password)
		if hashErr != nil {
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		user, err = h.users.CreateWithRole(r.Context(), req.Email, hash, "employee")
	} else if err == nil {
		if !user.IsActive || !auth.CheckPassword(req.Password, user.PasswordHash) {
			writeError(w, http.StatusUnauthorized, "invalid credentials")
			return
		}
	} else {
		slog.Error("find bootstrap user", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not create user")
		return
	}
	if err := h.users.SetRole(r.Context(), user.ID, "admin"); err != nil {
		slog.Error("promote bootstrap user", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	h.issueTokens(w, r, user.ID, user.Email, "admin", http.StatusOK)
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req credentialsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Email == "" || req.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}
	user, err := h.users.FindByEmail(r.Context(), req.Email)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusUnauthorized, "invalid credentials")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if !auth.CheckPassword(req.Password, user.PasswordHash) {
		writeError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}
	if !user.IsActive {
		writeError(w, http.StatusForbidden, "account deactivated")
		return
	}
	h.issueTokens(w, r, user.ID, user.Email, user.Role, http.StatusOK)
}

func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RefreshToken string `json:"refresh_token"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RefreshToken == "" {
		writeError(w, http.StatusBadRequest, "refresh_token required")
		return
	}
	claims, err := auth.ValidateToken(req.RefreshToken, h.secret)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
		return
	}
	if _, err := h.refreshTokens.FindUserIDByToken(r.Context(), req.RefreshToken); err != nil {
		writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
		return
	}
	if err := h.refreshTokens.Delete(r.Context(), req.RefreshToken); err != nil {
		slog.Error("delete old refresh token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	user, err := h.users.FindByID(r.Context(), claims.UserID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
			return
		}
		slog.Error("find user", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	role, err := h.users.GetRole(r.Context(), user.ID)
	if err != nil {
		slog.Error("get user role", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	h.issueTokens(w, r, user.ID, user.Email, role, http.StatusOK)
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RefreshToken string `json:"refresh_token"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RefreshToken == "" {
		writeError(w, http.StatusBadRequest, "refresh_token required")
		return
	}
	if err := h.refreshTokens.Delete(r.Context(), req.RefreshToken); err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
