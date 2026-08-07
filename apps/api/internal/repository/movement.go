package repository

import (
	"context"

	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
)

type MovementRepository struct{ pool *pgxpool.Pool }

func NewMovementRepository(pool *pgxpool.Pool) *MovementRepository {
	return &MovementRepository{pool: pool}
}

const movementSelect = `SELECT m.id,m.employee_id,e.first_name||' '||e.last_name,m.movement_type::text,m.effective_date::text,COALESCE(m.old_value,'{}'::jsonb),COALESCE(m.new_value,'{}'::jsonb),m.reason,m.requested_by,m.approved_by,m.status::text FROM employee_movements m JOIN employees e ON e.id=m.employee_id`

func scanMovement(row interface{ Scan(...any) error }, m *model.EmployeeMovement) error {
	return row.Scan(&m.ID, &m.EmployeeID, &m.EmployeeName, &m.MovementType, &m.EffectiveDate, &m.OldValue, &m.NewValue, &m.Reason, &m.RequestedBy, &m.ApprovedBy, &m.Status)
}

func (r *MovementRepository) Create(ctx context.Context, m *model.EmployeeMovement) (*model.EmployeeMovement, error) {
	var id string
	err := r.pool.QueryRow(ctx, `INSERT INTO employee_movements(employee_id,movement_type,effective_date,old_value,new_value,reason,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, m.EmployeeID, m.MovementType, m.EffectiveDate, m.OldValue, m.NewValue, m.Reason, m.RequestedBy).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.find(ctx, id)
}

func (r *MovementRepository) find(ctx context.Context, id string) (*model.EmployeeMovement, error) {
	m := new(model.EmployeeMovement)
	if err := scanMovement(r.pool.QueryRow(ctx, movementSelect+` WHERE m.id=$1`, id), m); err != nil {
		return nil, err
	}
	return m, nil
}

func (r *MovementRepository) List(ctx context.Context, employeeID, movementType, status string) ([]model.EmployeeMovement, error) {
	q := movementSelect + ` WHERE ($1='' OR m.employee_id=NULLIF($1,'')::uuid) AND ($2='' OR m.movement_type::text=$2) AND ($3='' OR m.status::text=$3) ORDER BY m.effective_date DESC,m.created_at DESC`
	return r.list(ctx, q, employeeID, movementType, status)
}

func (r *MovementRepository) ListByEmployee(ctx context.Context, employeeID string) ([]model.EmployeeMovement, error) {
	return r.list(ctx, movementSelect+` WHERE m.employee_id=$1 ORDER BY m.effective_date DESC,m.created_at DESC`, employeeID)
}

func (r *MovementRepository) list(ctx context.Context, query string, args ...any) ([]model.EmployeeMovement, error) {
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.EmployeeMovement, 0)
	for rows.Next() {
		var m model.EmployeeMovement
		if err := scanMovement(rows, &m); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *MovementRepository) Approve(ctx context.Context, id, approvedBy string) (*model.EmployeeMovement, error) {
	var approvedID string
	err := r.pool.QueryRow(ctx, `UPDATE employee_movements SET status='approved',approved_by=$2 WHERE id=$1 AND status='pending' RETURNING id`, id, approvedBy).Scan(&approvedID)
	if err != nil {
		return nil, err
	}
	return r.find(ctx, approvedID)
}
