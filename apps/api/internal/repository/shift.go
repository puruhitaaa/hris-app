package repository

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ShiftRepository struct{ pool *pgxpool.Pool }

func NewShiftRepository(pool *pgxpool.Pool) *ShiftRepository { return &ShiftRepository{pool: pool} }

func (r *ShiftRepository) ListPatterns(ctx context.Context) ([]model.ShiftPattern, error) {
	rows, err := r.pool.Query(ctx, `SELECT id,name,start_time,end_time,is_active,created_at,updated_at FROM shift_patterns ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.ShiftPattern
	for rows.Next() {
		var v model.ShiftPattern
		if err := rows.Scan(&v.ID, &v.Name, &v.StartTime, &v.EndTime, &v.IsActive, &v.CreatedAt, &v.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
func (r *ShiftRepository) GetPattern(ctx context.Context, id uuid.UUID) (*model.ShiftPattern, error) {
	var out model.ShiftPattern
	err := r.pool.QueryRow(ctx, `SELECT id,name,start_time,end_time,is_active,created_at,updated_at FROM shift_patterns WHERE id=$1`, id).Scan(&out.ID, &out.Name, &out.StartTime, &out.EndTime, &out.IsActive, &out.CreatedAt, &out.UpdatedAt)
	return &out, err
}
func (r *ShiftRepository) CreatePattern(ctx context.Context, v model.ShiftPattern) (*model.ShiftPattern, error) {
	var out model.ShiftPattern
	err := r.pool.QueryRow(ctx, `INSERT INTO shift_patterns(name,start_time,end_time,is_active) VALUES($1,$2,$3,$4) RETURNING id,name,start_time,end_time,is_active,created_at,updated_at`, v.Name, v.StartTime, v.EndTime, v.IsActive).Scan(&out.ID, &out.Name, &out.StartTime, &out.EndTime, &out.IsActive, &out.CreatedAt, &out.UpdatedAt)
	return &out, err
}
func (r *ShiftRepository) UpdatePattern(ctx context.Context, id string, v model.ShiftPattern) (*model.ShiftPattern, error) {
	var out model.ShiftPattern
	err := r.pool.QueryRow(ctx, `UPDATE shift_patterns SET name=COALESCE($2,name),start_time=COALESCE($3,start_time),end_time=COALESCE($4,end_time),is_active=COALESCE($5,is_active) WHERE id=$1 RETURNING id,name,start_time,end_time,is_active,created_at,updated_at`, id, v.Name, v.StartTime, v.EndTime, v.IsActive).Scan(&out.ID, &out.Name, &out.StartTime, &out.EndTime, &out.IsActive, &out.CreatedAt, &out.UpdatedAt)
	return &out, err
}
func (r *ShiftRepository) GetAssignment(ctx context.Context, employeeID string) (*model.EmployeeShiftAssignment, error) {
	var v model.EmployeeShiftAssignment
	err := r.pool.QueryRow(ctx, `SELECT id,employee_id,shift_pattern_id,effective_date,end_date,created_at FROM employee_shift_assignments WHERE employee_id=$1 AND effective_date<=CURRENT_DATE AND (end_date IS NULL OR end_date>=CURRENT_DATE) ORDER BY effective_date DESC LIMIT 1`, employeeID).Scan(&v.ID, &v.EmployeeID, &v.ShiftPatternID, &v.EffectiveDate, &v.EndDate, &v.CreatedAt)
	return &v, err
}
func (r *ShiftRepository) Assign(ctx context.Context, v model.EmployeeShiftAssignment) (*model.EmployeeShiftAssignment, error) {
	var out model.EmployeeShiftAssignment
	err := r.pool.QueryRow(ctx, `INSERT INTO employee_shift_assignments(employee_id,shift_pattern_id,effective_date,end_date) VALUES($1,$2,$3,$4) RETURNING id,employee_id,shift_pattern_id,effective_date,end_date,created_at`, v.EmployeeID, v.ShiftPatternID, v.EffectiveDate, v.EndDate).Scan(&out.ID, &out.EmployeeID, &out.ShiftPatternID, &out.EffectiveDate, &out.EndDate, &out.CreatedAt)
	return &out, err
}
func (r *ShiftRepository) ListRoster(ctx context.Context, start, end time.Time) ([]model.RosterEntry, error) {
	rows, err := r.pool.Query(ctx, `SELECT sr.id,sr.employee_id,e.first_name||' '||e.last_name,e.employee_number,sr.shift_pattern_id,sp.name,sr.roster_date FROM shift_rosters sr JOIN employees e ON e.id=sr.employee_id JOIN shift_patterns sp ON sp.id=sr.shift_pattern_id WHERE sr.roster_date BETWEEN $1 AND $2 ORDER BY sr.roster_date,e.employee_number`, start, end)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.RosterEntry
	for rows.Next() {
		var v model.RosterEntry
		if err := rows.Scan(&v.ID, &v.EmployeeID, &v.EmployeeName, &v.EmployeeNumber, &v.ShiftPatternID, &v.ShiftPatternName, &v.Date); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
func (r *ShiftRepository) UpsertRoster(ctx context.Context, v model.RosterEntry) (*model.RosterEntry, error) {
	var out model.RosterEntry
	err := r.pool.QueryRow(ctx, `INSERT INTO shift_rosters(employee_id,shift_pattern_id,roster_date) VALUES($1,$2,$3) ON CONFLICT(employee_id,roster_date) DO UPDATE SET shift_pattern_id=EXCLUDED.shift_pattern_id RETURNING id,employee_id,shift_pattern_id,roster_date`, v.EmployeeID, v.ShiftPatternID, v.Date).Scan(&out.ID, &out.EmployeeID, &out.ShiftPatternID, &out.Date)
	return &out, err
}
