package model

type OrgUnit struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Code        *string   `json:"code,omitempty"`
	ParentID    *string   `json:"parent_id,omitempty"`
	ManagerID   *string   `json:"manager_id,omitempty"`
	ManagerName *string   `json:"manager_name,omitempty"`
	Headcount   int       `json:"headcount"`
	Children    []OrgUnit `json:"children,omitempty"`
}
