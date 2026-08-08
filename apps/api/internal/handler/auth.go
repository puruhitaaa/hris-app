package handler

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hris-app/api/internal/auth"
	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
)

type AuthHandler struct {
	db              *pgxpool.Pool
	users           *repository.UserRepository
	refreshTokens   *repository.RefreshTokenRepository
	audit           *repository.AuditRepository
	secret          string
	bootstrapSecret string
	accessExpiry    time.Duration
	refreshExpiry   time.Duration
}

var bootstrapMu sync.Mutex

func NewAuthHandler(db *pgxpool.Pool, users *repository.UserRepository, refreshTokens *repository.RefreshTokenRepository, audit *repository.AuditRepository, secret, bootstrapSecret string, accessExpiry, refreshExpiry time.Duration) *AuthHandler {
	return &AuthHandler{db: db, users: users, refreshTokens: refreshTokens, audit: audit, secret: secret, bootstrapSecret: bootstrapSecret, accessExpiry: accessExpiry, refreshExpiry: refreshExpiry}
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
	tokenVersion, err := h.users.GetTokenVersion(r.Context(), userID)
	if err != nil {
		slog.Error("get user token version", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if role == "" {
		var err error
		role, err = h.users.GetRole(r.Context(), userID)
		if err != nil {
			slog.Error("get user role", "err", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
	}
	access, err := auth.GenerateAccessToken(userID, role, h.secret, h.accessExpiry, tokenVersion)
	if err != nil {
		slog.Error("generate access token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	refresh, err := auth.GenerateRefreshToken(userID, h.secret, h.refreshExpiry, tokenVersion)
	if err != nil {
		slog.Error("generate refresh token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if err := h.refreshTokens.Create(r.Context(), userID, refresh, tokenVersion, time.Now().Add(h.refreshExpiry)); err != nil {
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
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}
	req.Email = normalizeEmail(req.Email)
	if !validEmail(req.Email) {
		writeError(w, http.StatusBadRequest, "invalid email format")
		return
	}
	if req.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}
	if len(req.Password) < 8 {
		writeError(w, http.StatusBadRequest, "password must be at least 8 characters")
		return
	}
	if len(req.Password) > 72 {
		writeError(w, http.StatusBadRequest, "password must not exceed 72 characters")
		return
	}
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
	logAudit(r.Context(), h.audit, "register", "user", user.ID, "", auditIP(r), nil, map[string]any{"email": user.Email, "role": user.Role}, nil)
	h.issueTokens(w, r, user.ID, user.Email, user.Role, http.StatusCreated)
}

func (h *AuthHandler) Bootstrap(w http.ResponseWriter, r *http.Request) {
	var req credentialsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Email == "" || req.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}

	bootstrapMu.Lock()
	defer bootstrapMu.Unlock()

	if h.bootstrapSecret != "" && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Bootstrap-Secret")), []byte(h.bootstrapSecret)) != 1 {
		writeError(w, http.StatusForbidden, "invalid bootstrap secret")
		return
	}

	tx, err := h.db.Begin(r.Context())
	if err != nil {
		slog.Error("begin bootstrap transaction", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	defer tx.Rollback(r.Context())

	var adminCount int
	if err := tx.QueryRow(r.Context(), `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&adminCount); err != nil {
		slog.Error("check admin user", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if h.bootstrapSecret == "" && adminCount > 0 {
		writeError(w, http.StatusForbidden, "admin already exists")
		return
	}

	var user model.User
	err = tx.QueryRow(r.Context(), `SELECT id, email, password_hash, role, is_active, created_at, updated_at FROM users WHERE email = $1`, req.Email).
		Scan(&user.ID, &user.Email, &user.PasswordHash, &user.Role, &user.IsActive, &user.CreatedAt, &user.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		hash, hashErr := auth.HashPassword(req.Password)
		if hashErr != nil {
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		err = tx.QueryRow(r.Context(), `INSERT INTO users (email, password_hash, role, token_version) VALUES ($1, $2, 'employee', 1) RETURNING id, email, password_hash, role, is_active, created_at, updated_at`, req.Email, hash).
			Scan(&user.ID, &user.Email, &user.PasswordHash, &user.Role, &user.IsActive, &user.CreatedAt, &user.UpdatedAt)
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
	if _, err := tx.Exec(r.Context(), `UPDATE users SET role = 'admin' WHERE id = $1`, user.ID); err != nil {
		slog.Error("promote bootstrap user", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE users SET token_version = token_version + 1 WHERE id = $1`, user.ID); err != nil {
		slog.Error("invalidate bootstrap tokens", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		slog.Error("commit bootstrap transaction", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	slog.Info("security event", "event", "bootstrap_admin_promoted", "user_id", user.ID, "email", user.Email)
	h.issueTokens(w, r, user.ID, user.Email, "admin", http.StatusOK)
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req credentialsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}
	req.Email = normalizeEmail(req.Email)
	if !validEmail(req.Email) || req.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password required")
		return
	}
	user, err := h.users.FindByEmail(r.Context(), req.Email)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			logAudit(r.Context(), h.audit, "login", "user", "", "", auditIP(r), nil, map[string]any{"email": req.Email, "success": false}, nil)
			writeError(w, http.StatusUnauthorized, "invalid credentials")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if !auth.CheckPassword(req.Password, user.PasswordHash) {
		logAudit(r.Context(), h.audit, "login", "user", user.ID, user.ID, auditIP(r), nil, map[string]any{"email": user.Email, "success": false}, nil)
		writeError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}
	if !user.IsActive {
		logAudit(r.Context(), h.audit, "login", "user", user.ID, user.ID, auditIP(r), nil, map[string]any{"email": user.Email, "success": false, "reason": "account_deactivated"}, nil)
		writeError(w, http.StatusForbidden, "account deactivated")
		return
	}
	logAudit(r.Context(), h.audit, "login", "user", user.ID, user.ID, auditIP(r), nil, map[string]any{"email": user.Email, "success": true}, nil)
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
		logAudit(r.Context(), h.audit, "refresh", "user", "", "", auditIP(r), nil, map[string]any{"success": false}, nil)
		writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
		return
	}
	userID, tokenVersion, err := h.refreshTokens.FindUserIDByToken(r.Context(), req.RefreshToken)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
		return
	}
	if claims.UserID != userID {
		writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
		return
	}
	currentVersion, err := h.users.GetTokenVersion(r.Context(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
			return
		}
		slog.Error("get refresh token version", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if claims.TokenVersion != tokenVersion || tokenVersion != currentVersion {
		logAudit(r.Context(), h.audit, "refresh", "user", userID, userID, auditIP(r), nil, map[string]any{"success": false}, nil)
		writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
		return
	}
	user, err := h.users.FindByID(r.Context(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusUnauthorized, "invalid or expired refresh token")
			return
		}
		slog.Error("find user", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if !user.IsActive {
		if err := h.refreshTokens.Delete(r.Context(), req.RefreshToken); err != nil {
			slog.Error("delete deactivated user refresh token", "err", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		writeError(w, http.StatusForbidden, "account deactivated")
		return
	}
	role, err := h.users.GetRole(r.Context(), user.ID)
	if err != nil {
		slog.Error("get user role", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	access, err := auth.GenerateAccessToken(user.ID, role, h.secret, h.accessExpiry, tokenVersion)
	if err != nil {
		slog.Error("generate access token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	refresh, err := auth.GenerateRefreshToken(user.ID, h.secret, h.refreshExpiry, tokenVersion)
	if err != nil {
		slog.Error("generate refresh token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	oldTokenHash := repository.HashToken(req.RefreshToken)
	newTokenHash := repository.HashToken(refresh)
	tx, err := h.db.Begin(r.Context())
	if err != nil {
		slog.Error("failed to begin transaction", "error", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	defer tx.Rollback(r.Context())
	result, err := tx.Exec(r.Context(),
		`DELETE FROM refresh_tokens WHERE token = $1 AND user_id = $2`,
		oldTokenHash, userID)
	if err != nil {
		slog.Error("delete old refresh token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if result.RowsAffected() == 0 {
		slog.Warn("refresh token reuse detected", "user_id", userID)
		if _, err := tx.Exec(r.Context(), `DELETE FROM refresh_tokens WHERE user_id = $1`, userID); err != nil {
			slog.Error("delete reused user's refresh tokens", "err", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if err := tx.Commit(r.Context()); err != nil {
			slog.Error("commit refresh token reuse cleanup", "err", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		writeError(w, http.StatusUnauthorized, "invalid refresh token")
		return
	}
	if _, err = tx.Exec(r.Context(),
		`INSERT INTO refresh_tokens (user_id, token, token_version, expires_at) VALUES ($1, $2, $3, $4)`,
		userID, newTokenHash, tokenVersion, time.Now().Add(h.refreshExpiry)); err != nil {
		slog.Error("store rotated refresh token", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		slog.Error("commit refresh token rotation", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	logAudit(r.Context(), h.audit, "refresh", "user", user.ID, user.ID, auditIP(r), nil, map[string]any{"success": true}, nil)
	writeJSON(w, http.StatusOK, tokenResponse{
		AccessToken:  access,
		RefreshToken: refresh,
		User:         &tokenUser{ID: user.ID, Email: user.Email, Role: role},
	})
}

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func validEmail(email string) bool {
	if email == "" || strings.Count(email, "@") != 1 {
		return false
	}
	parts := strings.SplitN(email, "@", 2)
	return parts[0] != "" && parts[1] != "" && strings.Contains(parts[1], ".")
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
	userID := ""
	if claims, err := auth.ValidateToken(req.RefreshToken, h.secret); err == nil {
		userID = claims.UserID
	}
	logAudit(r.Context(), h.audit, "logout", "user", userID, userID, auditIP(r), nil, map[string]any{"success": true}, nil)
	w.WriteHeader(http.StatusNoContent)
}
