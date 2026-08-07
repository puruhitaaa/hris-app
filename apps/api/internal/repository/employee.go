package repository

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hris-app/api/internal/model"
)

type EmployeeRepository struct{ pool *pgxpool.Pool }

func NewEmployeeRepository(pool *pgxpool.Pool) *EmployeeRepository {
	return &EmployeeRepository{pool: pool}
}

const employeeSelect = `
	SELECT e.id, e.user_id, e.employee_number, e.first_name, e.last_name, u.email,
		e.phone, e.date_of_birth::text, e.gender, e.address, e.emergency_contact_name,
		e.emergency_contact_phone, e.hire_date::text, e.status::text,
		e.created_at::text, e.updated_at::text
	FROM employees e LEFT JOIN users u ON u.id = e.user_id`

func scanEmployee(row pgx.Row, e *model.Employee) error {
	return row.Scan(&e.ID, &e.UserID, &e.EmployeeNumber, &e.FirstName, &e.LastName, &e.Email,
		&e.Phone, &e.DateOfBirth, &e.Gender, &e.Address, &e.EmergencyContactName,
		&e.EmergencyContactPhone, &e.HireDate, &e.Status, &e.CreatedAt, &e.UpdatedAt)
}

func (r *EmployeeRepository) List(ctx context.Context, search, status string, limit, offset int) ([]model.Employee, int, error) {
	where := ` WHERE ($1 = '' OR e.first_name ILIKE '%' || $1 || '%' OR e.last_name ILIKE '%' || $1 || '%' OR e.employee_number ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%') AND ($2 = '' OR e.status::text = $2)`
	var total int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM employees e LEFT JOIN users u ON u.id = e.user_id`+where, search, status).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := r.pool.Query(ctx, employeeSelect+where+` ORDER BY e.last_name, e.first_name LIMIT $3 OFFSET $4`, search, status, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	result := make([]model.Employee, 0)
	for rows.Next() {
		var e model.Employee
		if err := rows.Scan(&e.ID, &e.UserID, &e.EmployeeNumber, &e.FirstName, &e.LastName, &e.Email,
			&e.Phone, &e.DateOfBirth, &e.Gender, &e.Address, &e.EmergencyContactName,
			&e.EmergencyContactPhone, &e.HireDate, &e.Status, &e.CreatedAt, &e.UpdatedAt); err != nil {
			return nil, 0, err
		}
		result = append(result, e)
	}
	return result, total, rows.Err()
}

func (r *EmployeeRepository) Create(ctx context.Context, e *model.Employee) (*model.Employee, error) {
	var id string
	err := r.pool.QueryRow(ctx, `INSERT INTO employees
		(user_id, employee_number, first_name, last_name, date_of_birth, gender, phone, address,
		emergency_contact_name, emergency_contact_phone, hire_date, status)
		VALUES ($1, COALESCE(NULLIF($2, ''), 'EMP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))), $3, $4, NULLIF($5, '')::date, $6, $7, $8, $9, $10, $11, COALESCE(NULLIF($12, ''), 'active')::employment_status)
		RETURNING id`, e.UserID, e.EmployeeNumber, e.FirstName, e.LastName, e.DateOfBirth, e.Gender, e.Phone,
		e.Address, e.EmergencyContactName, e.EmergencyContactPhone, e.HireDate, e.Status).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.FindByID(ctx, id)
}

func (r *EmployeeRepository) FindByID(ctx context.Context, id string) (*model.Employee, error) {
	e := new(model.Employee)
	if err := scanEmployee(r.pool.QueryRow(ctx, employeeSelect+` WHERE e.id = $1`, id), e); err != nil {
		return nil, err
	}
	return e, nil
}

func (r *EmployeeRepository) Update(ctx context.Context, id string, e *model.Employee) (*model.Employee, error) {
	var updatedID string
	err := r.pool.QueryRow(ctx, `UPDATE employees SET employee_number=$2, first_name=$3, last_name=$4,
		date_of_birth=NULLIF($5, '')::date, gender=$6, phone=$7, address=$8, emergency_contact_name=$9,
		emergency_contact_phone=$10, hire_date=NULLIF($11, '')::date WHERE id=$1 RETURNING id`, id, e.EmployeeNumber,
		e.FirstName, e.LastName, e.DateOfBirth, e.Gender, e.Phone, e.Address, e.EmergencyContactName,
		e.EmergencyContactPhone, e.HireDate).Scan(&updatedID)
	if err != nil {
		return nil, err
	}
	return r.FindByID(ctx, updatedID)
}

func (r *EmployeeRepository) Deactivate(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx, `UPDATE employees SET status='terminated'::employment_status WHERE id=$1`, id)
	return err
}

func (r *EmployeeRepository) GetHistory(ctx context.Context, employeeID string) ([]model.OrgAssignment, error) {
	rows, err := r.pool.Query(ctx, `SELECT a.id, a.employee_id, a.org_unit_id, o.name, a.position,
		a.is_current, a.effective_date::text, a.end_date::text, a.created_at::text
		FROM employee_org_assignments a JOIN organizational_units o ON o.id=a.org_unit_id
		WHERE a.employee_id=$1 ORDER BY a.effective_date DESC, a.created_at DESC`, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	history := make([]model.OrgAssignment, 0)
	for rows.Next() {
		var a model.OrgAssignment
		if err := rows.Scan(&a.ID, &a.EmployeeID, &a.OrgUnitID, &a.OrgUnitName, &a.Position, &a.IsCurrent,
			&a.EffectiveDate, &a.EndDate, &a.CreatedAt); err != nil {
			return nil, err
		}
		history = append(history, a)
	}
	return history, rows.Err()
}

func (r *EmployeeRepository) GetUserID(ctx context.Context, employeeID string) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `SELECT user_id FROM employees WHERE id=$1`, employeeID).Scan(&id)
	return id, err
}
