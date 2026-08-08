package repository

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type RefreshTokenRepository struct {
	pool *pgxpool.Pool
}

func NewRefreshTokenRepository(pool *pgxpool.Pool) *RefreshTokenRepository {
	return &RefreshTokenRepository{pool: pool}
}

func hashToken(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

func HashToken(token string) string {
	return hashToken(token)
}

func (r *RefreshTokenRepository) Create(ctx context.Context, userID, token string, tokenVersion int, expiresAt time.Time) error {
	tokenHash := hashToken(token)
	_, err := r.pool.Exec(ctx,
		`INSERT INTO refresh_tokens (user_id, token, token_version, expires_at) VALUES ($1, $2, $3, $4)`,
		userID, tokenHash, tokenVersion, expiresAt)
	return err
}

func (r *RefreshTokenRepository) FindUserIDByToken(ctx context.Context, token string) (string, int, error) {
	var userID string
	var tokenVersion int
	tokenHash := hashToken(token)
	err := r.pool.QueryRow(ctx,
		`SELECT user_id, token_version FROM refresh_tokens WHERE token = $1 AND expires_at > now()`, tokenHash).
		Scan(&userID, &tokenVersion)
	return userID, tokenVersion, err
}

func (r *RefreshTokenRepository) Delete(ctx context.Context, token string) error {
	tokenHash := hashToken(token)
	_, err := r.pool.Exec(ctx, `DELETE FROM refresh_tokens WHERE token = $1`, tokenHash)
	return err
}

func (r *RefreshTokenRepository) DeleteByUserID(ctx context.Context, userID string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM refresh_tokens WHERE user_id = $1`, userID)
	return err
}
