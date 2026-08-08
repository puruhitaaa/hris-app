package repository

import (
	"context"
	"errors"
	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInsufficientLeaveBalance = errors.New("insufficient leave balance")

type LeaveRepository struct{ pool *pgxpool.Pool }

func NewLeaveRepository(pool *pgxpool.Pool) *LeaveRepository { return &LeaveRepository{pool: pool} }
func (r *LeaveRepository) ListTypes(ctx context.Context) ([]model.LeaveType, error) {
	rows, e := r.pool.Query(ctx, `SELECT id,name,code,accrual_rate,max_balance,carryover_allowed,max_carryover,is_active,created_at,updated_at FROM leave_types ORDER BY name`)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var o []model.LeaveType
	for rows.Next() {
		var v model.LeaveType
		if e = rows.Scan(&v.ID, &v.Name, &v.Code, &v.AccrualRate, &v.MaxBalance, &v.CarryoverAllowed, &v.MaxCarryover, &v.IsActive, &v.CreatedAt, &v.UpdatedAt); e != nil {
			return nil, e
		}
		o = append(o, v)
	}
	return o, rows.Err()
}
func (r *LeaveRepository) CreateType(ctx context.Context, v model.LeaveType) (*model.LeaveType, error) {
	var o model.LeaveType
	e := r.pool.QueryRow(ctx, `INSERT INTO leave_types(name,code,accrual_rate,max_balance,carryover_allowed,max_carryover,is_active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,code,accrual_rate,max_balance,carryover_allowed,max_carryover,is_active,created_at,updated_at`, v.Name, v.Code, v.AccrualRate, v.MaxBalance, v.CarryoverAllowed, v.MaxCarryover, v.IsActive).Scan(&o.ID, &o.Name, &o.Code, &o.AccrualRate, &o.MaxBalance, &o.CarryoverAllowed, &o.MaxCarryover, &o.IsActive, &o.CreatedAt, &o.UpdatedAt)
	return &o, e
}
func (r *LeaveRepository) UpdateType(ctx context.Context, id string, v model.LeaveType) (*model.LeaveType, error) {
	var o model.LeaveType
	e := r.pool.QueryRow(ctx, `UPDATE leave_types SET name=COALESCE(NULLIF($2,''),name),code=COALESCE(NULLIF($3,''),code),accrual_rate=$4,max_balance=$5,carryover_allowed=$6,max_carryover=$7,is_active=$8 WHERE id=$1 RETURNING id,name,code,accrual_rate,max_balance,carryover_allowed,max_carryover,is_active,created_at,updated_at`, id, v.Name, v.Code, v.AccrualRate, v.MaxBalance, v.CarryoverAllowed, v.MaxCarryover, v.IsActive).Scan(&o.ID, &o.Name, &o.Code, &o.AccrualRate, &o.MaxBalance, &o.CarryoverAllowed, &o.MaxCarryover, &o.IsActive, &o.CreatedAt, &o.UpdatedAt)
	return &o, e
}
func (r *LeaveRepository) FindType(ctx context.Context, id string) (*model.LeaveType, error) {
	var v model.LeaveType
	e := r.pool.QueryRow(ctx, `SELECT id,name,code,accrual_rate,max_balance,carryover_allowed,max_carryover,is_active,created_at,updated_at FROM leave_types WHERE id=$1`, id).Scan(&v.ID, &v.Name, &v.Code, &v.AccrualRate, &v.MaxBalance, &v.CarryoverAllowed, &v.MaxCarryover, &v.IsActive, &v.CreatedAt, &v.UpdatedAt)
	return &v, e
}
func (r *LeaveRepository) Balances(ctx context.Context, employee string, year int) ([]model.LeaveBalance, error) {
	rows, e := r.pool.Query(ctx, `SELECT b.leave_type_id,t.name,t.code,b.balance,b.used,b.year FROM employee_leave_balances b JOIN leave_types t ON t.id=b.leave_type_id WHERE b.employee_id=$1 AND b.year=$2 ORDER BY t.name`, employee, year)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var o []model.LeaveBalance
	for rows.Next() {
		var v model.LeaveBalance
		if e = rows.Scan(&v.LeaveTypeID, &v.LeaveTypeName, &v.LeaveTypeCode, &v.Balance, &v.Used, &v.Year); e != nil {
			return nil, e
		}
		o = append(o, v)
	}
	return o, rows.Err()
}
func (r *LeaveRepository) SetBalance(ctx context.Context, employee, leaveType string, year int, balance float64) error {
	_, e := r.pool.Exec(ctx, `INSERT INTO employee_leave_balances(employee_id,leave_type_id,year,balance,used) VALUES($1,$2,$3,$4,0) ON CONFLICT(employee_id,leave_type_id,year) DO UPDATE SET balance=EXCLUDED.balance,used=0`, employee, leaveType, year, balance)
	return e
}
func (r *LeaveRepository) CreateRequest(ctx context.Context, v model.LeaveRequest) (*model.LeaveRequest, error) {
	var o model.LeaveRequest
	e := r.pool.QueryRow(ctx, `INSERT INTO leave_requests(employee_id,leave_type_id,start_date,end_date,days,reason) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,employee_id,leave_type_id,start_date,end_date,days,reason,status,created_at,updated_at`, v.EmployeeID, v.LeaveTypeID, v.StartDate, v.EndDate, v.Days, v.Reason).Scan(&o.ID, &o.EmployeeID, &o.LeaveTypeID, &o.StartDate, &o.EndDate, &o.Days, &o.Reason, &o.Status, &o.CreatedAt, &o.UpdatedAt)
	return &o, e
}
func (r *LeaveRepository) ListRequests(ctx context.Context, status, employee string) ([]model.LeaveRequest, error) {
	if employee == "" {
		return r.listRequests(ctx, status, nil)
	}
	return r.listRequests(ctx, status, []string{employee})
}

func (r *LeaveRepository) ListRequestsForEmployees(ctx context.Context, status string, employees []string) ([]model.LeaveRequest, error) {
	return r.listRequests(ctx, status, employees)
}

func (r *LeaveRepository) listRequests(ctx context.Context, status string, employees []string) ([]model.LeaveRequest, error) {
	q := `SELECT lr.id,lr.employee_id,e.first_name||' '||e.last_name,e.employee_number,lr.leave_type_id,t.name,lr.start_date,lr.end_date,lr.days,lr.reason,lr.status,lr.approved_by,lr.approved_at,lr.rejection_reason,lr.created_at,lr.updated_at FROM leave_requests lr JOIN employees e ON e.id=lr.employee_id JOIN leave_types t ON t.id=lr.leave_type_id WHERE 1=1`
	args := []any{}
	if status != "" {
		args = append(args, status)
		q += ` AND lr.status=$` + num(len(args))
	}
	if employees != nil {
		if len(employees) == 0 {
			q += ` AND FALSE`
		} else {
			args = append(args, employees)
			q += ` AND lr.employee_id=ANY($` + num(len(args)) + `::uuid[])`
		}
	}
	q += ` ORDER BY lr.created_at DESC`
	rows, e := r.pool.Query(ctx, q, args...)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var o []model.LeaveRequest
	for rows.Next() {
		var v model.LeaveRequest
		if e = rows.Scan(&v.ID, &v.EmployeeID, &v.EmployeeName, &v.EmployeeNumber, &v.LeaveTypeID, &v.LeaveTypeName, &v.StartDate, &v.EndDate, &v.Days, &v.Reason, &v.Status, &v.ApprovedBy, &v.ApprovedAt, &v.RejectionReason, &v.CreatedAt, &v.UpdatedAt); e != nil {
			return nil, e
		}
		o = append(o, v)
	}
	return o, rows.Err()
}
func (r *LeaveRepository) FindRequest(ctx context.Context, id string) (*model.LeaveRequest, error) {
	var v model.LeaveRequest
	e := r.pool.QueryRow(ctx, `SELECT id,employee_id,leave_type_id,start_date,end_date,days,reason,status,approved_by,approved_at,rejection_reason,created_at,updated_at FROM leave_requests WHERE id=$1`, id).Scan(&v.ID, &v.EmployeeID, &v.LeaveTypeID, &v.StartDate, &v.EndDate, &v.Days, &v.Reason, &v.Status, &v.ApprovedBy, &v.ApprovedAt, &v.RejectionReason, &v.CreatedAt, &v.UpdatedAt)
	return &v, e
}
func (r *LeaveRepository) Approve(ctx context.Context, id, approver string) (*model.LeaveRequest, error) {
	tx, e := r.pool.Begin(ctx)
	if e != nil {
		return nil, e
	}
	defer tx.Rollback(ctx)
	var v model.LeaveRequest
	e = tx.QueryRow(ctx, `UPDATE leave_requests SET status='approved',approved_by=$2,approved_at=now() WHERE id=$1 AND status='pending' RETURNING id,employee_id,leave_type_id,start_date,end_date,days,reason,status,approved_by,approved_at,rejection_reason,created_at,updated_at`, id, approver).Scan(&v.ID, &v.EmployeeID, &v.LeaveTypeID, &v.StartDate, &v.EndDate, &v.Days, &v.Reason, &v.Status, &v.ApprovedBy, &v.ApprovedAt, &v.RejectionReason, &v.CreatedAt, &v.UpdatedAt)
	if e != nil {
		return nil, e
	}
	tag, e := tx.Exec(ctx, `UPDATE employee_leave_balances SET balance=balance-$1,used=used+$1 WHERE employee_id=$2 AND leave_type_id=$3 AND year=$4 AND balance >= $1`, v.Days, v.EmployeeID, v.LeaveTypeID, v.StartDate.Year())
	if e != nil {
		return nil, e
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrInsufficientLeaveBalance
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &v, nil
}
func (r *LeaveRepository) Reject(ctx context.Context, id, reason string) (*model.LeaveRequest, error) {
	var v model.LeaveRequest
	e := r.pool.QueryRow(ctx, `UPDATE leave_requests SET status='rejected',rejection_reason=$2 WHERE id=$1 AND status='pending' RETURNING id,employee_id,leave_type_id,start_date,end_date,days,reason,status,approved_by,approved_at,rejection_reason,created_at,updated_at`, id, reason).Scan(&v.ID, &v.EmployeeID, &v.LeaveTypeID, &v.StartDate, &v.EndDate, &v.Days, &v.Reason, &v.Status, &v.ApprovedBy, &v.ApprovedAt, &v.RejectionReason, &v.CreatedAt, &v.UpdatedAt)
	return &v, e
}
func (r *LeaveRepository) Cancel(ctx context.Context, id string) (*model.LeaveRequest, error) {
	tx, e := r.pool.Begin(ctx)
	if e != nil {
		return nil, e
	}
	defer tx.Rollback(ctx)
	var v model.LeaveRequest
	e = tx.QueryRow(ctx, `UPDATE leave_requests SET status='cancelled' WHERE id=$1 AND status IN ('pending','approved') RETURNING id,employee_id,leave_type_id,start_date,end_date,days,reason,status,approved_by,approved_at,rejection_reason,created_at,updated_at`, id).Scan(&v.ID, &v.EmployeeID, &v.LeaveTypeID, &v.StartDate, &v.EndDate, &v.Days, &v.Reason, &v.Status, &v.ApprovedBy, &v.ApprovedAt, &v.RejectionReason, &v.CreatedAt, &v.UpdatedAt)
	if e != nil {
		return nil, e
	}
	if v.ApprovedBy != nil {
		if _, e = tx.Exec(ctx, `UPDATE employee_leave_balances SET balance=balance+$1,used=used-$1 WHERE employee_id=$2 AND leave_type_id=$3 AND year=$4`, v.Days, v.EmployeeID, v.LeaveTypeID, v.StartDate.Year()); e != nil {
			return nil, e
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &v, nil
}
func (r *LeaveRepository) HasBalance(ctx context.Context, employee, leaveType string, year int, days float64) (bool, error) {
	var ok bool
	e := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM employee_leave_balances WHERE employee_id=$1 AND leave_type_id=$2 AND year=$3 AND balance >= $4)`, employee, leaveType, year, days).Scan(&ok)
	return ok, e
}
