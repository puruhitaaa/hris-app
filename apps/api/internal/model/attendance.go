package model

type AttendanceRecord struct {
	ID             string   `json:"id"`
	EmployeeID     string   `json:"employee_id"`
	EmployeeName   string   `json:"employee_name,omitempty"`
	EmployeeNumber string   `json:"employee_number,omitempty"`
	AttendanceDate string   `json:"attendance_date"`
	ClockIn        *string  `json:"clock_in"`
	ClockOut       *string  `json:"clock_out"`
	Status         string   `json:"status"`
	HoursWorked    *float64 `json:"hours_worked"`
	OvertimeHours  float64  `json:"overtime_hours"`
	Notes          *string  `json:"notes"`
}

type AttendanceCorrection struct {
	ID                 string  `json:"id"`
	AttendanceRecordID string  `json:"attendance_record_id"`
	RequestedBy        string  `json:"requested_by"`
	EmployeeName       string  `json:"employee_name,omitempty"`
	OriginalClockIn    *string `json:"original_clock_in"`
	OriginalClockOut   *string `json:"original_clock_out"`
	RequestedClockIn   *string `json:"requested_clock_in"`
	RequestedClockOut  *string `json:"requested_clock_out"`
	Reason             string  `json:"reason"`
	Status             string  `json:"status"`
	ReviewedBy         *string `json:"reviewed_by"`
	ReviewedAt         *string `json:"reviewed_at"`
	ReviewComment      *string `json:"review_comment"`
}

type Holiday struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	HolidayDate string `json:"holiday_date"`
	IsRecurring bool   `json:"is_recurring"`
}
