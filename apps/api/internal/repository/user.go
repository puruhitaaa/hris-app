package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hris-app/api/internal/model"
)

type UserRepository struct {
	pool *pgxpool.Pool
}

func NewUserRepository(pool *pgxpool.Pool) *UserRepository {
	return &UserRepository{pool: pool}
}

func (r *UserRepository) FindByEmail(ctx context.Context, email string) (*model.User, error) {
	var u model.User
	err := r.pool.QueryRow(ctx,
		`SELECT id, email, password_hash, role, is_active, created_at, updated_at FROM users WHERE LOWER(email) = LOWER($1)`, email).
		Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &u.IsActive, &u.CreatedAt, &u.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *UserRepository) FindByID(ctx context.Context, id string) (*model.User, error) {
	var u model.User
	err := r.pool.QueryRow(ctx,
		`SELECT id, email, password_hash, role, is_active, created_at, updated_at FROM users WHERE id = $1`, id).
		Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &u.IsActive, &u.CreatedAt, &u.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *UserRepository) Create(ctx context.Context, email, passwordHash string) (*model.User, error) {
	return r.CreateWithRole(ctx, email, passwordHash, "employee")
}

func (r *UserRepository) CreateWithRole(ctx context.Context, email, passwordHash, role string) (*model.User, error) {
	var u model.User
	err := r.pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash, role, token_version) VALUES ($1, $2, $3, 1)
		 RETURNING id, email, password_hash, role, is_active, created_at, updated_at`, email, passwordHash, role).
		Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &u.IsActive, &u.CreatedAt, &u.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *UserRepository) GetRole(ctx context.Context, userID string) (string, error) {
	var role string
	err := r.pool.QueryRow(ctx, `SELECT role FROM users WHERE id = $1`, userID).Scan(&role)
	return role, err
}

func (r *UserRepository) GetTokenVersion(ctx context.Context, userID string) (int, error) {
	var tokenVersion int
	err := r.pool.QueryRow(ctx, `SELECT token_version FROM users WHERE id = $1`, userID).Scan(&tokenVersion)
	return tokenVersion, err
}

func (r *UserRepository) IncrementTokenVersion(ctx context.Context, userID string) error {
	_, err := r.pool.Exec(ctx, `UPDATE users SET token_version = token_version + 1 WHERE id = $1`, userID)
	return err
}

func (r *UserRepository) HasAdmin(ctx context.Context) (bool, error) {
	var count int
	err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&count)
	return count > 0, err
}

func (r *UserRepository) CountActiveAdmins(ctx context.Context) (int, error) {
	var count int
	err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = true`).Scan(&count)
	return count, err
}

func (r *UserRepository) SetRole(ctx context.Context, id, role string) error {
	_, err := r.pool.Exec(ctx, `UPDATE users SET role = $1 WHERE id = $2`, role, id)
	return err
}

func (r *UserRepository) List(ctx context.Context) ([]model.AppUser, error) {
	rows, err := r.pool.Query(ctx, `SELECT u.id,COALESCE(e.first_name||' '||e.last_name,''),u.email,u.role,u.is_active FROM users u LEFT JOIN employees e ON e.user_id=u.id ORDER BY u.email`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.AppUser
	for rows.Next() {
		var v model.AppUser
		if err := rows.Scan(&v.ID, &v.Name, &v.Email, &v.Role, &v.IsActive); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
func (r *UserRepository) UpdateRole(ctx context.Context, id, role string) (*model.AppUser, error) {
	var v model.AppUser
	err := r.pool.QueryRow(ctx, `UPDATE users SET role=$2 WHERE id=$1 RETURNING id,email,role,is_active`, id, role).Scan(&v.ID, &v.Email, &v.Role, &v.IsActive)
	return &v, err
}
func (r *UserRepository) UpdateStatus(ctx context.Context, id string, active bool) (*model.AppUser, error) {
	var v model.AppUser
	err := r.pool.QueryRow(ctx, `UPDATE users SET is_active=$2 WHERE id=$1 RETURNING id,email,role,is_active`, id, active).Scan(&v.ID, &v.Email, &v.Role, &v.IsActive)
	return &v, err
}
func (r *UserRepository) SetPassword(ctx context.Context, id, hash string) error {
	_, err := r.pool.Exec(ctx, `UPDATE users SET password_hash=$2 WHERE id=$1`, id, hash)
	return err
}

func (r *UserRepository) UpdatePassword(ctx context.Context, id, hash string) error {
	return r.SetPassword(ctx, id, hash)
}
func (r *UserRepository) EmployeeID(ctx context.Context, userID string) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `SELECT id FROM employees WHERE user_id=$1`, userID).Scan(&id)
	return id, err
}
