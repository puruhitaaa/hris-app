package model

import "time"

type CompetencyCategory struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Description *string   `json:"description,omitempty"`
	CreatedAt   time.Time `json:"created_at,omitempty"`
}
type Competency struct {
	ID          string    `json:"id"`
	CategoryID  string    `json:"category_id"`
	Name        string    `json:"name"`
	Description *string   `json:"description,omitempty"`
	MaxLevel    int       `json:"max_level"`
	CreatedAt   time.Time `json:"created_at,omitempty"`
}
type EmployeeCompetency struct {
	ID                  string     `json:"id"`
	EmployeeID          string     `json:"employee_id"`
	CompetencyID        string     `json:"competency_id"`
	CurrentLevel        int        `json:"current_level"`
	AssessedBy          *string    `json:"assessed_by,omitempty"`
	AssessedAt          *time.Time `json:"assessed_at,omitempty"`
	CertificationName   *string    `json:"certification_name,omitempty"`
	CertificationExpiry *time.Time `json:"certification_expiry,omitempty"`
}
type CompetencyMatrixItem struct {
	CompetencyID   string `json:"competency_id"`
	CompetencyName string `json:"competency_name"`
	CategoryID     string `json:"category_id"`
	Level          *int   `json:"level"`
}
type CompetencyMatrixRow struct {
	EmployeeID     string                 `json:"employee_id"`
	EmployeeName   string                 `json:"employee_name"`
	EmployeeNumber string                 `json:"employee_number"`
	Department     *string                `json:"department,omitempty"`
	Competencies   []CompetencyMatrixItem `json:"competencies"`
}
