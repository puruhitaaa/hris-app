package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hris-app/api/internal/model"
)

type OrgUnitRepository struct{ pool *pgxpool.Pool }

func NewOrgUnitRepository(pool *pgxpool.Pool) *OrgUnitRepository {
	return &OrgUnitRepository{pool: pool}
}

const orgSelect = `SELECT o.id, o.name, o.code, o.parent_id, o.manager_id,
	CASE WHEN e.id IS NULL THEN NULL ELSE e.first_name || ' ' || e.last_name END,
	(SELECT count(*) FROM employee_org_assignments a WHERE a.org_unit_id=o.id AND a.is_current)
	FROM organizational_units o LEFT JOIN employees e ON e.id=o.manager_id`

func scanOrg(row interface{ Scan(...any) error }, u *model.OrgUnit) error {
	return row.Scan(&u.ID, &u.Name, &u.Code, &u.ParentID, &u.ManagerID, &u.ManagerName, &u.Headcount)
}

func (r *OrgUnitRepository) ListTree(ctx context.Context) ([]model.OrgUnit, error) {
	rows, err := r.pool.Query(ctx, orgSelect+` ORDER BY o.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	units := make([]model.OrgUnit, 0)
	for rows.Next() {
		var u model.OrgUnit
		if err := scanOrg(rows, &u); err != nil {
			return nil, err
		}
		units = append(units, u)
	}
	return units, rows.Err()
}

func (r *OrgUnitRepository) Create(ctx context.Context, u *model.OrgUnit) (*model.OrgUnit, error) {
	var id string
	if err := r.pool.QueryRow(ctx, `INSERT INTO organizational_units (name, code, parent_id, manager_id)
		VALUES ($1,$2,$3,$4) RETURNING id`, u.Name, u.Code, u.ParentID, u.ManagerID).Scan(&id); err != nil {
		return nil, err
	}
	return r.FindByID(ctx, id)
}

func (r *OrgUnitRepository) FindByID(ctx context.Context, id string) (*model.OrgUnit, error) {
	u := new(model.OrgUnit)
	if err := scanOrg(r.pool.QueryRow(ctx, orgSelect+` WHERE o.id=$1`, id), u); err != nil {
		return nil, err
	}
	return u, nil
}

func (r *OrgUnitRepository) Update(ctx context.Context, id string, u *model.OrgUnit) (*model.OrgUnit, error) {
	var updatedID string
	if err := r.pool.QueryRow(ctx, `UPDATE organizational_units SET name=$2, code=$3, parent_id=$4, manager_id=$5 WHERE id=$1 RETURNING id`, id, u.Name, u.Code, u.ParentID, u.ManagerID).Scan(&updatedID); err != nil {
		return nil, err
	}
	return r.FindByID(ctx, updatedID)
}

func (r *OrgUnitRepository) Delete(ctx context.Context, id string) error {
	children, err := r.HasChildren(ctx, id)
	if err != nil {
		return err
	}
	if children {
		return ErrOrgUnitNotEmpty
	}
	members, err := r.HasMembers(ctx, id)
	if err != nil {
		return err
	}
	if members {
		return ErrOrgUnitNotEmpty
	}
	_, err = r.pool.Exec(ctx, `DELETE FROM organizational_units WHERE id=$1`, id)
	return err
}

func (r *OrgUnitRepository) GetMembers(ctx context.Context, orgUnitID string) ([]model.Employee, error) {
	rows, err := r.pool.Query(ctx, employeeSelect+` JOIN employee_org_assignments a ON a.employee_id=e.id
		WHERE a.org_unit_id=$1 AND a.is_current ORDER BY e.last_name, e.first_name`, orgUnitID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	members := make([]model.Employee, 0)
	for rows.Next() {
		var e model.Employee
		if err := rows.Scan(&e.ID, &e.UserID, &e.EmployeeNumber, &e.FirstName, &e.LastName, &e.Email,
			&e.Phone, &e.DateOfBirth, &e.Gender, &e.Address, &e.EmergencyContactName,
			&e.EmergencyContactPhone, &e.HireDate, &e.Status, &e.CreatedAt, &e.UpdatedAt); err != nil {
			return nil, err
		}
		members = append(members, e)
	}
	return members, rows.Err()
}

func (r *OrgUnitRepository) HasChildren(ctx context.Context, id string) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM organizational_units WHERE parent_id=$1)`, id).Scan(&exists)
	return exists, err
}

func (r *OrgUnitRepository) HasMembers(ctx context.Context, id string) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM employee_org_assignments WHERE org_unit_id=$1)`, id).Scan(&exists)
	return exists, err
}

var ErrOrgUnitNotEmpty = errOrgUnitNotEmpty{}

type errOrgUnitNotEmpty struct{}

func (errOrgUnitNotEmpty) Error() string { return "organizational unit is not empty" }
