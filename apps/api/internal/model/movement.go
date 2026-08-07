package model

type EmployeeMovement struct {
	ID            string  `json:"id"`
	EmployeeID    string  `json:"employee_id"`
	EmployeeName  string  `json:"employee_name,omitempty"`
	MovementType  string  `json:"movement_type"`
	EffectiveDate string  `json:"effective_date"`
	OldValue      []byte  `json:"old_value,omitempty"`
	NewValue      []byte  `json:"new_value,omitempty"`
	Reason        *string `json:"reason,omitempty"`
	RequestedBy   *string `json:"requested_by,omitempty"`
	ApprovedBy    *string `json:"approved_by,omitempty"`
	Status        string  `json:"status"`
}
