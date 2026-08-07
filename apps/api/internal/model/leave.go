package model

import "time"

type LeaveType struct {
	ID               string    `json:"id"`
	Name             string    `json:"name"`
	Code             string    `json:"code"`
	AccrualRate      float64   `json:"accrual_rate"`
	MaxBalance       int       `json:"max_balance"`
	CarryoverAllowed bool      `json:"carryover_allowed"`
	MaxCarryover     int       `json:"max_carryover"`
	IsActive         bool      `json:"is_active"`
	CreatedAt        time.Time `json:"created_at,omitempty"`
	UpdatedAt        time.Time `json:"updated_at,omitempty"`
}
type LeaveBalance struct {
	LeaveTypeID   string  `json:"leave_type_id"`
	LeaveTypeName string  `json:"leave_type_name"`
	LeaveTypeCode string  `json:"leave_type_code,omitempty"`
	Balance       float64 `json:"balance"`
	Accrued       float64 `json:"accrued,omitempty"`
	Used          float64 `json:"used,omitempty"`
	CarriedOver   float64 `json:"carried_over,omitempty"`
	Year          int     `json:"year,omitempty"`
}
type LeaveRequest struct {
	ID              string     `json:"id"`
	EmployeeID      string     `json:"employee_id"`
	EmployeeName    string     `json:"employee_name,omitempty"`
	EmployeeNumber  string     `json:"employee_number,omitempty"`
	LeaveTypeID     string     `json:"leave_type_id"`
	LeaveTypeName   string     `json:"leave_type_name,omitempty"`
	StartDate       time.Time  `json:"start_date"`
	EndDate         time.Time  `json:"end_date"`
	Days            float64    `json:"days"`
	Reason          *string    `json:"reason,omitempty"`
	Status          string     `json:"status"`
	ApprovedBy      *string    `json:"approved_by,omitempty"`
	ApprovedAt      *time.Time `json:"approved_at,omitempty"`
	RejectionReason *string    `json:"rejection_reason,omitempty"`
	CreatedAt       time.Time  `json:"created_at,omitempty"`
	UpdatedAt       time.Time  `json:"updated_at,omitempty"`
}
