package repository

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInvalidTransition = errors.New("invalid status transition")
var ErrOverlappingPeriod = errors.New("payroll period overlaps an existing run")

type payrollExecutor interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

type PayrollRepository struct {
	pool *pgxpool.Pool
	db   payrollExecutor
}

func NewPayrollRepository(pool *pgxpool.Pool) *PayrollRepository {
	return &PayrollRepository{pool: pool, db: pool}
}

func (r *PayrollRepository) executor() payrollExecutor { return r.db }

// WithTx keeps all payroll reads and writes on the same transaction connection.
func (r *PayrollRepository) WithTx(ctx context.Context, fn func(*PayrollRepository) error) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := fn(&PayrollRepository{pool: r.pool, db: tx}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

const payrollRunColumns = `id,period_start::text,period_end::text,status::text,total_employees,total_gross::text,total_deductions::text,total_net::text,processed_by,approved_by,approved_at::text,locked_at::text`

func scanRun(row interface{ Scan(...any) error }, v *model.PayrollRun) error {
	var gross, deductions, net string
	if err := row.Scan(&v.ID, &v.PeriodStart, &v.PeriodEnd, &v.Status, &v.TotalEmployees, &gross, &deductions, &net, &v.ProcessedBy, &v.ApprovedBy, &v.ApprovedAt, &v.LockedAt); err != nil {
		return err
	}
	var err error
	if v.TotalGross, err = numericToCents(gross); err != nil {
		return err
	}
	if v.TotalDeductions, err = numericToCents(deductions); err != nil {
		return err
	}
	v.TotalNet, err = numericToCents(net)
	return err
}

func (r *PayrollRepository) CreateRun(ctx context.Context, run *model.PayrollRun) (*model.PayrollRun, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('payroll_runs_period'))`); err != nil {
		return nil, err
	}
	var overlap bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM payroll_runs WHERE status <> 'cancelled' AND period_start <= $2::date AND period_end >= $1::date)`, run.PeriodStart, run.PeriodEnd).Scan(&overlap); err != nil {
		return nil, err
	}
	if overlap {
		return nil, ErrOverlappingPeriod
	}
	var id string
	if err = tx.QueryRow(ctx, `INSERT INTO payroll_runs(period_start,period_end,status,processed_by) VALUES($1,$2,'draft',$3) RETURNING id`, run.PeriodStart, run.PeriodEnd, run.ProcessedBy).Scan(&id); err != nil {
		return nil, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return r.findRunString(ctx, id)
}

func (r *PayrollRepository) ListRuns(ctx context.Context, status, from, to string) ([]model.PayrollRun, error) {
	rows, err := r.executor().Query(ctx, `SELECT `+payrollRunColumns+` FROM payroll_runs WHERE ($1='' OR status::text=$1) AND ($2='' OR period_start >= $2::date) AND ($3='' OR period_end <= $3::date) ORDER BY period_start DESC`, status, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.PayrollRun, 0)
	for rows.Next() {
		var v model.PayrollRun
		if err := scanRun(rows, &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (r *PayrollRepository) FindRun(ctx context.Context, id uuid.UUID) (*model.PayrollRun, error) {
	v := new(model.PayrollRun)
	if err := scanRun(r.executor().QueryRow(ctx, `SELECT `+payrollRunColumns+` FROM payroll_runs WHERE id=$1`, id), v); err != nil {
		return nil, err
	}
	return v, nil
}

func (r *PayrollRepository) findRunString(ctx context.Context, id string) (*model.PayrollRun, error) {
	runID, err := uuid.Parse(id)
	if err != nil {
		return nil, err
	}
	return r.FindRun(ctx, runID)
}

func (r *PayrollRepository) FindRunString(ctx context.Context, id string) (*model.PayrollRun, error) {
	return r.findRunString(ctx, id)
}

const payrollItemColumns = `p.id,p.payroll_run_id,p.employee_id,e.first_name||' '||e.last_name,e.employee_number,p.base_salary::text,p.overtime_pay::text,p.shift_allowance::text,p.bonus::text,p.other_earnings::text,p.gross_pay::text,p.tax_deduction::text,p.social_security::text,p.other_deductions::text,p.total_deductions::text,p.net_pay::text,p.notes`

func scanItem(row interface{ Scan(...any) error }, v *model.PayrollItem) error {
	var money [11]string
	if err := row.Scan(&v.ID, &v.PayrollRunID, &v.EmployeeID, &v.EmployeeName, &v.EmployeeNumber, &money[0], &money[1], &money[2], &money[3], &money[4], &money[5], &money[6], &money[7], &money[8], &money[9], &money[10], &v.Notes); err != nil {
		return err
	}
	values := []*int64{&v.BaseSalary, &v.OvertimePay, &v.ShiftAllowance, &v.Bonus, &v.OtherEarnings, &v.GrossPay, &v.TaxDeduction, &v.SocialSecurity, &v.OtherDeductions, &v.TotalDeductions, &v.NetPay}
	for i, value := range values {
		var err error
		if *value, err = numericToCents(money[i]); err != nil {
			return err
		}
	}
	return nil
}

func (r *PayrollRepository) ListItems(ctx context.Context, runID string) ([]model.PayrollItem, error) {
	rows, err := r.executor().Query(ctx, `SELECT `+payrollItemColumns+` FROM payroll_items p JOIN employees e ON e.id=p.employee_id WHERE p.payroll_run_id=$1 ORDER BY e.last_name,e.first_name`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.PayrollItem, 0)
	for rows.Next() {
		var v model.PayrollItem
		if err := scanItem(rows, &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (r *PayrollRepository) CreateItem(ctx context.Context, item *model.PayrollItem) (*model.PayrollItem, error) {
	var id string
	err := r.executor().QueryRow(ctx, `INSERT INTO payroll_items(payroll_run_id,employee_id,base_salary,overtime_pay,shift_allowance,bonus,other_earnings,gross_pay,tax_deduction,social_security,other_deductions,total_deductions,net_pay,notes) VALUES($1,$2,$3::numeric/100,$4::numeric/100,$5::numeric/100,$6::numeric/100,$7::numeric/100,$8::numeric/100,$9::numeric/100,$10::numeric/100,$11::numeric/100,$12::numeric/100,$13::numeric/100,$14) RETURNING id`, item.PayrollRunID, item.EmployeeID, item.BaseSalary, item.OvertimePay, item.ShiftAllowance, item.Bonus, item.OtherEarnings, item.GrossPay, item.TaxDeduction, item.SocialSecurity, item.OtherDeductions, item.TotalDeductions, item.NetPay, item.Notes).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.findItem(ctx, id)
}

func (r *PayrollRepository) findItem(ctx context.Context, id string) (*model.PayrollItem, error) {
	v := new(model.PayrollItem)
	if err := scanItem(r.executor().QueryRow(ctx, `SELECT `+payrollItemColumns+` FROM payroll_items p JOIN employees e ON e.id=p.employee_id WHERE p.id=$1`, id), v); err != nil {
		return nil, err
	}
	return v, nil
}

func (r *PayrollRepository) UpdateRunTotals(ctx context.Context, runID string) error {
	_, err := r.executor().Exec(ctx, `UPDATE payroll_runs SET total_employees=(SELECT count(*) FROM payroll_items WHERE payroll_run_id=$1),total_gross=COALESCE((SELECT sum(gross_pay) FROM payroll_items WHERE payroll_run_id=$1),0),total_deductions=COALESCE((SELECT sum(total_deductions) FROM payroll_items WHERE payroll_run_id=$1),0),total_net=COALESCE((SELECT sum(net_pay) FROM payroll_items WHERE payroll_run_id=$1),0) WHERE id=$1`, runID)
	return err
}

func (r *PayrollRepository) UpdateRunStatus(ctx context.Context, id, expected, status string) (*model.PayrollRun, error) {
	tag, err := r.executor().Exec(ctx, `UPDATE payroll_runs SET status=$3::payroll_status WHERE id=$1 AND status=$2::payroll_status`, id, expected, status)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrInvalidTransition
	}
	return r.findRunString(ctx, id)
}

func (r *PayrollRepository) ClaimRun(ctx context.Context, id string) (*model.PayrollRun, error) {
	v := new(model.PayrollRun)
	err := scanRun(r.executor().QueryRow(ctx, `UPDATE payroll_runs SET status='processing' WHERE id=$1 AND status='draft' RETURNING `+payrollRunColumns, id), v)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvalidTransition
	}
	if err != nil {
		return nil, err
	}
	return v, nil
}

func (r *PayrollRepository) ApproveRun(ctx context.Context, id, approvedBy string) (*model.PayrollRun, error) {
	tag, err := r.executor().Exec(ctx, `UPDATE payroll_runs SET status='approved',approved_by=$2,approved_at=now() WHERE id=$1 AND status='pending_approval'`, id, approvedBy)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrInvalidTransition
	}
	return r.findRunString(ctx, id)
}

func (r *PayrollRepository) LockRun(ctx context.Context, id string) (*model.PayrollRun, error) {
	tag, err := r.executor().Exec(ctx, `UPDATE payroll_runs SET status='locked',locked_at=now() WHERE id=$1 AND status='approved'`, id)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrInvalidTransition
	}
	return r.findRunString(ctx, id)
}

func (r *PayrollRepository) OverrideItem(ctx context.Context, id string, item *model.PayrollItem) (*model.PayrollItem, error) {
	tag, err := r.executor().Exec(ctx, `UPDATE payroll_items SET base_salary=$2::numeric/100,overtime_pay=$3::numeric/100,shift_allowance=$4::numeric/100,bonus=$5::numeric/100,other_earnings=$6::numeric/100,gross_pay=$7::numeric/100,tax_deduction=$8::numeric/100,social_security=$9::numeric/100,other_deductions=$10::numeric/100,total_deductions=$11::numeric/100,net_pay=$12::numeric/100,notes=$13 WHERE id=$1 AND EXISTS (SELECT 1 FROM payroll_runs WHERE payroll_runs.id=payroll_items.payroll_run_id AND payroll_runs.status <> 'locked')`, id, item.BaseSalary, item.OvertimePay, item.ShiftAllowance, item.Bonus, item.OtherEarnings, item.GrossPay, item.TaxDeduction, item.SocialSecurity, item.OtherDeductions, item.TotalDeductions, item.NetPay, item.Notes)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrInvalidTransition
	}
	return r.findItem(ctx, id)
}

func (r *PayrollRepository) FindItem(ctx context.Context, id string) (*model.PayrollItem, error) {
	return r.findItem(ctx, id)
}

func (r *PayrollRepository) GetLatestSalary(ctx context.Context, employeeID, periodEnd string) (int64, error) {
	var salary string
	err := r.executor().QueryRow(ctx, `SELECT COALESCE(NULLIF(COALESCE(new_value->>'base_salary',new_value->>'salary'),'')::numeric,0)::text FROM employee_movements WHERE employee_id=$1 AND status='approved' AND effective_date <= $2::date AND movement_type IN ('hire','salary_adjustment','promotion','demotion') ORDER BY effective_date DESC,created_at DESC LIMIT 1`, employeeID, periodEnd).Scan(&salary)
	if err != nil {
		return 0, err
	}
	return numericToCents(salary)
}

func (r *PayrollRepository) GetActiveEmployees(ctx context.Context) ([]model.Employee, error) {
	rows, err := r.executor().Query(ctx, `SELECT e.id,e.user_id,e.employee_number,e.first_name,e.last_name,COALESCE(u.email,''),e.phone,e.date_of_birth::text,e.gender,e.address,e.emergency_contact_name,e.emergency_contact_phone,e.hire_date::text,e.status::text,e.created_at::text,e.updated_at::text FROM employees e LEFT JOIN users u ON u.id=e.user_id WHERE e.status='active' ORDER BY e.last_name,e.first_name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Employee, 0)
	for rows.Next() {
		var e model.Employee
		if err := rows.Scan(&e.ID, &e.UserID, &e.EmployeeNumber, &e.FirstName, &e.LastName, &e.Email, &e.Phone, &e.DateOfBirth, &e.Gender, &e.Address, &e.EmergencyContactName, &e.EmergencyContactPhone, &e.HireDate, &e.Status, &e.CreatedAt, &e.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (r *PayrollRepository) GetAttendanceSummary(ctx context.Context, employeeID, from, to string) (hoursWorked, overtimeHours float64, err error) {
	err = r.executor().QueryRow(ctx, `SELECT COALESCE(sum(hours_worked),0),COALESCE(sum(overtime_hours),0) FROM attendance_records WHERE employee_id=$1 AND attendance_date BETWEEN $2::date AND $3::date`, employeeID, from, to).Scan(&hoursWorked, &overtimeHours)
	return
}

func (r *PayrollRepository) GetApprovedLeaveDays(ctx context.Context, employeeID, from, to string) (float64, error) {
	var days float64
	err := r.executor().QueryRow(ctx, `SELECT COALESCE(sum(days),0) FROM leave_requests WHERE employee_id=$1 AND status='approved' AND start_date <= $3::date AND end_date >= $2::date`, employeeID, from, to).Scan(&days)
	return days, err
}

type PayslipRow struct {
	EmployeeID, EmployeeName, EmployeeNumber, Department string
	PeriodStart, PeriodEnd, Status                       string
	Item                                                 model.PayrollItem
}
type PayrollSummaryRow struct {
	Department      string `json:"department"`
	Headcount       int    `json:"headcount"`
	TotalGross      int64  `json:"total_gross"`
	TotalDeductions int64  `json:"total_deductions"`
	TotalNet        int64  `json:"total_net"`
	Average         int64  `json:"average"`
}

func (r *PayrollRepository) Payslip(ctx context.Context, employeeID, runID string) (*PayslipRow, error) {
	var p PayslipRow
	var money [11]string
	err := r.executor().QueryRow(ctx, `SELECT e.id,e.first_name||' '||e.last_name,e.employee_number,COALESCE(o.name,''),r.period_start::text,r.period_end::text,p.id,p.payroll_run_id,p.employee_id,e.first_name||' '||e.last_name,e.employee_number,p.base_salary::text,p.overtime_pay::text,p.shift_allowance::text,p.bonus::text,p.other_earnings::text,p.gross_pay::text,p.tax_deduction::text,p.social_security::text,p.other_deductions::text,p.total_deductions::text,p.net_pay::text,p.notes FROM payroll_runs r JOIN payroll_items p ON p.payroll_run_id=r.id JOIN employees e ON e.id=p.employee_id LEFT JOIN employee_org_assignments a ON a.employee_id=e.id AND a.is_current LEFT JOIN organizational_units o ON o.id=a.org_unit_id WHERE e.id=$1 AND r.id=$2`, employeeID, runID).Scan(&p.EmployeeID, &p.EmployeeName, &p.EmployeeNumber, &p.Department, &p.PeriodStart, &p.PeriodEnd, &p.Item.ID, &p.Item.PayrollRunID, &p.Item.EmployeeID, &p.Item.EmployeeName, &p.Item.EmployeeNumber, &money[0], &money[1], &money[2], &money[3], &money[4], &money[5], &money[6], &money[7], &money[8], &money[9], &money[10], &p.Item.Notes)
	if err != nil {
		return &p, err
	}
	values := []*int64{&p.Item.BaseSalary, &p.Item.OvertimePay, &p.Item.ShiftAllowance, &p.Item.Bonus, &p.Item.OtherEarnings, &p.Item.GrossPay, &p.Item.TaxDeduction, &p.Item.SocialSecurity, &p.Item.OtherDeductions, &p.Item.TotalDeductions, &p.Item.NetPay}
	for i, value := range values {
		if *value, err = numericToCents(money[i]); err != nil {
			return &p, err
		}
	}
	return &p, nil
}

func (r *PayrollRepository) Payslips(ctx context.Context, runID string) ([]PayslipRow, error) {
	rows, err := r.executor().Query(ctx, `SELECT e.id,e.first_name||' '||e.last_name,e.employee_number,COALESCE(o.name,''),r.period_start::text,r.period_end::text,p.net_pay::text,r.status::text FROM payroll_runs r JOIN payroll_items p ON p.payroll_run_id=r.id JOIN employees e ON e.id=p.employee_id LEFT JOIN employee_org_assignments a ON a.employee_id=e.id AND a.is_current LEFT JOIN organizational_units o ON o.id=a.org_unit_id WHERE r.id=$1 ORDER BY e.last_name,e.first_name`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]PayslipRow, 0)
	for rows.Next() {
		var p PayslipRow
		var net string
		if err := rows.Scan(&p.EmployeeID, &p.EmployeeName, &p.EmployeeNumber, &p.Department, &p.PeriodStart, &p.PeriodEnd, &net, &p.Status); err != nil {
			return nil, err
		}
		if p.Item.NetPay, err = numericToCents(net); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *PayrollRepository) Summary(ctx context.Context, runID uuid.UUID, department string, employeeIDs []string) ([]PayrollSummaryRow, error) {
	args := []any{runID, department}
	filter := ""
	if employeeIDs != nil {
		if len(employeeIDs) == 0 {
			filter = " AND FALSE"
		} else {
			placeholders := make([]string, len(employeeIDs))
			for i, id := range employeeIDs {
				args = append(args, id)
				placeholders[i] = fmt.Sprintf("$%d", i+3)
			}
			filter = " AND p.employee_id IN (" + strings.Join(placeholders, ",") + ")"
		}
	}
	rows, err := r.executor().Query(ctx, `SELECT COALESCE(o.name,'Unassigned'),count(*),COALESCE(sum(p.gross_pay),0)::text,COALESCE(sum(p.total_deductions),0)::text,COALESCE(sum(p.net_pay),0)::text,COALESCE(avg(p.net_pay),0)::text FROM payroll_items p JOIN employees e ON e.id=p.employee_id LEFT JOIN employee_org_assignments a ON a.employee_id=e.id AND a.is_current LEFT JOIN organizational_units o ON o.id=a.org_unit_id WHERE p.payroll_run_id=$1 AND ($2='' OR o.name=$2)`+filter+` GROUP BY o.name ORDER BY 1`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]PayrollSummaryRow, 0)
	for rows.Next() {
		var v PayrollSummaryRow
		var gross, deductions, net, average string
		if err := rows.Scan(&v.Department, &v.Headcount, &gross, &deductions, &net, &average); err != nil {
			return nil, err
		}
		if v.TotalGross, err = numericToCents(gross); err != nil {
			return nil, err
		}
		if v.TotalDeductions, err = numericToCents(deductions); err != nil {
			return nil, err
		}
		if v.TotalNet, err = numericToCents(net); err != nil {
			return nil, err
		}
		if v.Average, err = numericToCents(average); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func numericToCents(value string) (int64, error) {
	f, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		return 0, fmt.Errorf("invalid monetary value %q", value)
	}
	return int64(math.Round(f * 100)), nil
}
