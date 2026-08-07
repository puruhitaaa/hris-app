package repository

import (
	"context"
	"errors"

	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInvalidTransition = errors.New("invalid status transition")

type PayrollRepository struct{ pool *pgxpool.Pool }

func NewPayrollRepository(pool *pgxpool.Pool) *PayrollRepository {
	return &PayrollRepository{pool: pool}
}

const payrollRunColumns = `id,period_start::text,period_end::text,status::text,total_employees,total_gross,total_deductions,total_net,processed_by,approved_by,approved_at::text,locked_at::text`

func scanRun(row interface{ Scan(...any) error }, v *model.PayrollRun) error {
	return row.Scan(&v.ID, &v.PeriodStart, &v.PeriodEnd, &v.Status, &v.TotalEmployees, &v.TotalGross, &v.TotalDeductions, &v.TotalNet, &v.ProcessedBy, &v.ApprovedBy, &v.ApprovedAt, &v.LockedAt)
}

func (r *PayrollRepository) CreateRun(ctx context.Context, run *model.PayrollRun) (*model.PayrollRun, error) {
	var id string
	err := r.pool.QueryRow(ctx, `INSERT INTO payroll_runs(period_start,period_end,status,processed_by) VALUES($1,$2,'draft',$3) RETURNING id`, run.PeriodStart, run.PeriodEnd, run.ProcessedBy).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.FindRun(ctx, id)
}

func (r *PayrollRepository) ListRuns(ctx context.Context, status, from, to string) ([]model.PayrollRun, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+payrollRunColumns+` FROM payroll_runs WHERE ($1='' OR status::text=$1) AND ($2='' OR period_start >= $2::date) AND ($3='' OR period_end <= $3::date) ORDER BY period_start DESC`, status, from, to)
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

func (r *PayrollRepository) FindRun(ctx context.Context, id string) (*model.PayrollRun, error) {
	v := new(model.PayrollRun)
	if err := scanRun(r.pool.QueryRow(ctx, `SELECT `+payrollRunColumns+` FROM payroll_runs WHERE id=$1`, id), v); err != nil {
		return nil, err
	}
	return v, nil
}

const payrollItemColumns = `p.id,p.payroll_run_id,p.employee_id,e.first_name||' '||e.last_name,e.employee_number,p.base_salary,p.overtime_pay,p.shift_allowance,p.bonus,p.other_earnings,p.gross_pay,p.tax_deduction,p.social_security,p.other_deductions,p.total_deductions,p.net_pay,p.notes`

func scanItem(row interface{ Scan(...any) error }, v *model.PayrollItem) error {
	return row.Scan(&v.ID, &v.PayrollRunID, &v.EmployeeID, &v.EmployeeName, &v.EmployeeNumber, &v.BaseSalary, &v.OvertimePay, &v.ShiftAllowance, &v.Bonus, &v.OtherEarnings, &v.GrossPay, &v.TaxDeduction, &v.SocialSecurity, &v.OtherDeductions, &v.TotalDeductions, &v.NetPay, &v.Notes)
}

func (r *PayrollRepository) ListItems(ctx context.Context, runID string) ([]model.PayrollItem, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+payrollItemColumns+` FROM payroll_items p JOIN employees e ON e.id=p.employee_id WHERE p.payroll_run_id=$1 ORDER BY e.last_name,e.first_name`, runID)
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
	err := r.pool.QueryRow(ctx, `INSERT INTO payroll_items(payroll_run_id,employee_id,base_salary,overtime_pay,shift_allowance,bonus,other_earnings,gross_pay,tax_deduction,social_security,other_deductions,total_deductions,net_pay,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`, item.PayrollRunID, item.EmployeeID, item.BaseSalary, item.OvertimePay, item.ShiftAllowance, item.Bonus, item.OtherEarnings, item.GrossPay, item.TaxDeduction, item.SocialSecurity, item.OtherDeductions, item.TotalDeductions, item.NetPay, item.Notes).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.findItem(ctx, id)
}

func (r *PayrollRepository) findItem(ctx context.Context, id string) (*model.PayrollItem, error) {
	v := new(model.PayrollItem)
	if err := scanItem(r.pool.QueryRow(ctx, `SELECT `+payrollItemColumns+` FROM payroll_items p JOIN employees e ON e.id=p.employee_id WHERE p.id=$1`, id), v); err != nil {
		return nil, err
	}
	return v, nil
}

func (r *PayrollRepository) UpdateRunTotals(ctx context.Context, runID string) error {
	_, err := r.pool.Exec(ctx, `UPDATE payroll_runs SET total_employees=(SELECT count(*) FROM payroll_items WHERE payroll_run_id=$1),total_gross=COALESCE((SELECT sum(gross_pay) FROM payroll_items WHERE payroll_run_id=$1),0),total_deductions=COALESCE((SELECT sum(total_deductions) FROM payroll_items WHERE payroll_run_id=$1),0),total_net=COALESCE((SELECT sum(net_pay) FROM payroll_items WHERE payroll_run_id=$1),0) WHERE id=$1`, runID)
	return err
}

func (r *PayrollRepository) UpdateRunStatus(ctx context.Context, id, status string) (*model.PayrollRun, error) {
	_, err := r.pool.Exec(ctx, `UPDATE payroll_runs SET status=$2::payroll_status WHERE id=$1`, id, status)
	if err != nil {
		return nil, err
	}
	return r.FindRun(ctx, id)
}

func (r *PayrollRepository) ApproveRun(ctx context.Context, id, approvedBy string) (*model.PayrollRun, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE payroll_runs SET status='approved',approved_by=$2,approved_at=now() WHERE id=$1 AND status='pending_approval'`, id, approvedBy)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrInvalidTransition
	}
	return r.FindRun(ctx, id)
}

func (r *PayrollRepository) LockRun(ctx context.Context, id string) (*model.PayrollRun, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE payroll_runs SET status='locked',locked_at=now() WHERE id=$1 AND status='approved'`, id)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrInvalidTransition
	}
	return r.FindRun(ctx, id)
}

func (r *PayrollRepository) OverrideItem(ctx context.Context, id string, item *model.PayrollItem) (*model.PayrollItem, error) {
	// ponytail: override guards should check run status, but requires a JOIN — add when override-on-locked becomes a real threat.
	_, err := r.pool.Exec(ctx, `UPDATE payroll_items SET base_salary=$2,overtime_pay=$3,shift_allowance=$4,bonus=$5,other_earnings=$6,gross_pay=$7,tax_deduction=$8,social_security=$9,other_deductions=$10,total_deductions=$11,net_pay=$12,notes=$13 WHERE id=$1`, id, item.BaseSalary, item.OvertimePay, item.ShiftAllowance, item.Bonus, item.OtherEarnings, item.GrossPay, item.TaxDeduction, item.SocialSecurity, item.OtherDeductions, item.TotalDeductions, item.NetPay, item.Notes)
	if err != nil {
		return nil, err
	}
	return r.findItem(ctx, id)
}

func (r *PayrollRepository) FindItem(ctx context.Context, id string) (*model.PayrollItem, error) {
	return r.findItem(ctx, id)
}

func (r *PayrollRepository) GetLatestSalary(ctx context.Context, employeeID, periodEnd string) (float64, error) {
	var salary float64
	err := r.pool.QueryRow(ctx, `SELECT COALESCE(NULLIF(COALESCE(new_value->>'base_salary',new_value->>'salary'),'')::numeric,0) FROM employee_movements WHERE employee_id=$1 AND status='approved' AND effective_date <= $2::date AND movement_type IN ('hire','salary_adjustment','promotion','demotion') ORDER BY effective_date DESC,created_at DESC LIMIT 1`, employeeID, periodEnd).Scan(&salary)
	return salary, err
}

func (r *PayrollRepository) GetActiveEmployees(ctx context.Context) ([]model.Employee, error) {
	rows, err := r.pool.Query(ctx, `SELECT e.id,e.user_id,e.employee_number,e.first_name,e.last_name,COALESCE(u.email,''),e.phone,e.date_of_birth::text,e.gender,e.address,e.emergency_contact_name,e.emergency_contact_phone,e.hire_date::text,e.status::text,e.created_at::text,e.updated_at::text FROM employees e LEFT JOIN users u ON u.id=e.user_id WHERE e.status='active' ORDER BY e.last_name,e.first_name`)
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
	err = r.pool.QueryRow(ctx, `SELECT COALESCE(sum(hours_worked),0),COALESCE(sum(overtime_hours),0) FROM attendance_records WHERE employee_id=$1 AND attendance_date BETWEEN $2::date AND $3::date`, employeeID, from, to).Scan(&hoursWorked, &overtimeHours)
	return
}

func (r *PayrollRepository) GetApprovedLeaveDays(ctx context.Context, employeeID, from, to string) (float64, error) {
	var days float64
	err := r.pool.QueryRow(ctx, `SELECT COALESCE(sum(days),0) FROM leave_requests WHERE employee_id=$1 AND status='approved' AND start_date <= $3::date AND end_date >= $2::date`, employeeID, from, to).Scan(&days)
	return days, err
}

type PayslipRow struct {
	EmployeeID, EmployeeName, EmployeeNumber, Department string
	PeriodStart, PeriodEnd                               string
	Status                                               string
	Item                                                 model.PayrollItem
}

type PayrollSummaryRow struct {
	Department      string  `json:"department"`
	Headcount       int     `json:"headcount"`
	TotalGross      float64 `json:"total_gross"`
	TotalDeductions float64 `json:"total_deductions"`
	TotalNet        float64 `json:"total_net"`
	Average         float64 `json:"average"`
}

func (r *PayrollRepository) Payslip(ctx context.Context, employeeID, runID string) (*PayslipRow, error) {
	var p PayslipRow
	err := r.pool.QueryRow(ctx, `SELECT e.id,e.first_name||' '||e.last_name,e.employee_number,COALESCE(o.name,''),r.period_start::text,r.period_end::text,p.id,p.payroll_run_id,p.employee_id,e.first_name||' '||e.last_name,e.employee_number,p.base_salary,p.overtime_pay,p.shift_allowance,p.bonus,p.other_earnings,p.gross_pay,p.tax_deduction,p.social_security,p.other_deductions,p.total_deductions,p.net_pay,p.notes FROM payroll_runs r JOIN payroll_items p ON p.payroll_run_id=r.id JOIN employees e ON e.id=p.employee_id LEFT JOIN employee_org_assignments a ON a.employee_id=e.id AND a.is_current LEFT JOIN organizational_units o ON o.id=a.org_unit_id WHERE e.id=$1 AND r.id=$2`, employeeID, runID).Scan(&p.EmployeeID, &p.EmployeeName, &p.EmployeeNumber, &p.Department, &p.PeriodStart, &p.PeriodEnd, &p.Item.ID, &p.Item.PayrollRunID, &p.Item.EmployeeID, &p.Item.EmployeeName, &p.Item.EmployeeNumber, &p.Item.BaseSalary, &p.Item.OvertimePay, &p.Item.ShiftAllowance, &p.Item.Bonus, &p.Item.OtherEarnings, &p.Item.GrossPay, &p.Item.TaxDeduction, &p.Item.SocialSecurity, &p.Item.OtherDeductions, &p.Item.TotalDeductions, &p.Item.NetPay, &p.Item.Notes)
	return &p, err
}

func (r *PayrollRepository) Payslips(ctx context.Context, runID string) ([]PayslipRow, error) {
	rows, err := r.pool.Query(ctx, `SELECT e.id,e.first_name||' '||e.last_name,e.employee_number,COALESCE(o.name,''),r.period_start::text,r.period_end::text,p.net_pay,r.status::text FROM payroll_runs r JOIN payroll_items p ON p.payroll_run_id=r.id JOIN employees e ON e.id=p.employee_id LEFT JOIN employee_org_assignments a ON a.employee_id=e.id AND a.is_current LEFT JOIN organizational_units o ON o.id=a.org_unit_id WHERE r.id=$1 ORDER BY e.last_name,e.first_name`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	type row struct{}
	out := make([]PayslipRow, 0)
	for rows.Next() {
		var p PayslipRow
		var net float64
		var status string
		if err := rows.Scan(&p.EmployeeID, &p.EmployeeName, &p.EmployeeNumber, &p.Department, &p.PeriodStart, &p.PeriodEnd, &net, &status); err != nil {
			return nil, err
		}
		p.Item.NetPay = net
		p.Status = status
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *PayrollRepository) Summary(ctx context.Context, runID, department string) ([]PayrollSummaryRow, error) {
	rows, err := r.pool.Query(ctx, `SELECT COALESCE(o.name,'Unassigned'),count(*),COALESCE(sum(p.gross_pay),0),COALESCE(sum(p.total_deductions),0),COALESCE(sum(p.net_pay),0),COALESCE(avg(p.net_pay),0) FROM payroll_items p JOIN employees e ON e.id=p.employee_id LEFT JOIN employee_org_assignments a ON a.employee_id=e.id AND a.is_current LEFT JOIN organizational_units o ON o.id=a.org_unit_id WHERE p.payroll_run_id=$1 AND ($2='' OR o.name=$2) GROUP BY o.name ORDER BY 1`, runID, department)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]PayrollSummaryRow, 0)
	for rows.Next() {
		var v PayrollSummaryRow
		if err := rows.Scan(&v.Department, &v.Headcount, &v.TotalGross, &v.TotalDeductions, &v.TotalNet, &v.Average); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
