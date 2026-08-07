package model

import "time"

type ShiftPattern struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	StartTime time.Time `json:"start_time"`
	EndTime   time.Time `json:"end_time"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at,omitempty"`
	UpdatedAt time.Time `json:"updated_at,omitempty"`
}

type EmployeeShiftAssignment struct {
	ID             string     `json:"id"`
	EmployeeID     string     `json:"employee_id"`
	ShiftPatternID string     `json:"shift_pattern_id"`
	EffectiveDate  time.Time  `json:"effective_date"`
	EndDate        *time.Time `json:"end_date,omitempty"`
	CreatedAt      time.Time  `json:"created_at,omitempty"`
}

type RosterEntry struct {
	ID               string    `json:"id"`
	EmployeeID       string    `json:"employee_id"`
	EmployeeName     string    `json:"employee_name,omitempty"`
	EmployeeNumber   string    `json:"employee_number,omitempty"`
	ShiftPatternID   string    `json:"shift_pattern_id"`
	ShiftPatternName string    `json:"shift_pattern_name,omitempty"`
	Date             time.Time `json:"date"`
}
