package model

type PayrollRun struct {
	ID              string  `json:"id"`
	PeriodStart     string  `json:"period_start"`
	PeriodEnd       string  `json:"period_end"`
	Status          string  `json:"status"`
	TotalEmployees  int     `json:"total_employees"`
	TotalGross      int64   `json:"total_gross"`
	TotalDeductions int64   `json:"total_deductions"`
	TotalNet        int64   `json:"total_net"`
	ProcessedBy     *string `json:"processed_by,omitempty"`
	ApprovedBy      *string `json:"approved_by,omitempty"`
	ApprovedAt      *string `json:"approved_at,omitempty"`
	LockedAt        *string `json:"locked_at,omitempty"`
}

type PayrollItem struct {
	ID              string  `json:"id"`
	PayrollRunID    string  `json:"payroll_run_id"`
	EmployeeID      string  `json:"employee_id"`
	EmployeeName    string  `json:"employee_name,omitempty"`
	EmployeeNumber  string  `json:"employee_number,omitempty"`
	BaseSalary      int64   `json:"base_salary"`
	OvertimePay     int64   `json:"overtime_pay"`
	ShiftAllowance  int64   `json:"shift_allowance"`
	Bonus           int64   `json:"bonus"`
	OtherEarnings   int64   `json:"other_earnings"`
	GrossPay        int64   `json:"gross_pay"`
	TaxDeduction    int64   `json:"tax_deduction"`
	SocialSecurity  int64   `json:"social_security"`
	OtherDeductions int64   `json:"other_deductions"`
	TotalDeductions int64   `json:"total_deductions"`
	NetPay          int64   `json:"net_pay"`
	Notes           *string `json:"notes,omitempty"`
}
