package model

type Employee struct {
	ID                    string  `json:"id"`
	UserID                *string `json:"user_id,omitempty"`
	EmployeeNumber        string  `json:"employee_number"`
	FirstName             string  `json:"first_name"`
	LastName              string  `json:"last_name"`
	Email                 string  `json:"email"`
	Phone                 *string `json:"phone,omitempty"`
	DateOfBirth           *string `json:"date_of_birth,omitempty"`
	Gender                *string `json:"gender,omitempty"`
	Address               *string `json:"address,omitempty"`
	EmergencyContactName  *string `json:"emergency_contact_name,omitempty"`
	EmergencyContactPhone *string `json:"emergency_contact_phone,omitempty"`
	HireDate              string  `json:"hire_date"`
	Status                string  `json:"status"`
	CreatedAt             string  `json:"created_at,omitempty"`
	UpdatedAt             string  `json:"updated_at,omitempty"`
}

type OrgAssignment struct {
	ID            string  `json:"id"`
	EmployeeID    string  `json:"employee_id"`
	OrgUnitID     string  `json:"org_unit_id"`
	OrgUnitName   string  `json:"org_unit_name"`
	Position      string  `json:"position"`
	IsCurrent     bool    `json:"is_current"`
	EffectiveDate string  `json:"effective_date"`
	EndDate       *string `json:"end_date,omitempty"`
	CreatedAt     string  `json:"created_at"`
}
