package model

type PayrollRun struct {
	ID              string  `json:"id"`
	PeriodStart     string  `json:"period_start"`
	PeriodEnd       string  `json:"period_end"`
	Status          string  `json:"status"`
	TotalEmployees  int     `json:"total_employees"`
	TotalGross      float64 `json:"total_gross"`
	TotalDeductions float64 `json:"total_deductions"`
	TotalNet        float64 `json:"total_net"`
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
	BaseSalary      float64 `json:"base_salary"`
	OvertimePay     float64 `json:"overtime_pay"`
	ShiftAllowance  float64 `json:"shift_allowance"`
	Bonus           float64 `json:"bonus"`
	OtherEarnings   float64 `json:"other_earnings"`
	GrossPay        float64 `json:"gross_pay"`
	TaxDeduction    float64 `json:"tax_deduction"`
	SocialSecurity  float64 `json:"social_security"`
	OtherDeductions float64 `json:"other_deductions"`
	TotalDeductions float64 `json:"total_deductions"`
	NetPay          float64 `json:"net_pay"`
	Notes           *string `json:"notes,omitempty"`
}
