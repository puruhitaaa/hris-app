package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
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

// ManagedEmployeeIDs returns current employees in org units managed by the
// manager, including descendants of those units.
func (r *OrgUnitRepository) ManagedEmployeeIDs(ctx context.Context, managerID string) ([]string, error) {
	rows, err := r.pool.Query(ctx, `WITH RECURSIVE managed_units AS (
		SELECT id FROM organizational_units WHERE manager_id=$1
		UNION ALL
		SELECT child.id FROM organizational_units child
		JOIN managed_units parent ON child.parent_id=parent.id
	)
	SELECT DISTINCT a.employee_id
	FROM employee_org_assignments a
	JOIN managed_units u ON u.id=a.org_unit_id
	WHERE a.is_current AND a.employee_id<>$1
	ORDER BY a.employee_id`, managerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := make([]string, 0)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (r *OrgUnitRepository) IsManagerOf(ctx context.Context, managerID, employeeID string) (bool, error) {
	var allowed bool
	err := r.pool.QueryRow(ctx, `WITH RECURSIVE managed_units AS (
		SELECT id FROM organizational_units WHERE manager_id=$1
		UNION ALL
		SELECT child.id FROM organizational_units child
		JOIN managed_units parent ON child.parent_id=parent.id
	)
	SELECT EXISTS(
		SELECT 1 FROM employee_org_assignments a
		JOIN managed_units u ON u.id=a.org_unit_id
		WHERE a.employee_id=$2 AND a.employee_id<>$1 AND a.is_current
	)`, managerID, employeeID).Scan(&allowed)
	return allowed, err
}

func (r *OrgUnitRepository) IsManagerOfUnit(ctx context.Context, managerID, orgUnitID string) (bool, error) {
	var allowed bool
	err := r.pool.QueryRow(ctx, `WITH RECURSIVE managed_units AS (
		SELECT id FROM organizational_units WHERE manager_id=$1
		UNION ALL
		SELECT child.id FROM organizational_units child
		JOIN managed_units parent ON child.parent_id=parent.id
	)
	SELECT EXISTS(SELECT 1 FROM managed_units WHERE id=$2)`, managerID, orgUnitID).Scan(&allowed)
	return allowed, err
}

const assignmentSelect = `SELECT a.id, a.employee_id, a.org_unit_id, o.name, a.position,
	a.is_current, a.effective_date::text, a.end_date::text, a.created_at::text
	FROM employee_org_assignments a JOIN organizational_units o ON o.id=a.org_unit_id`

func scanAssignment(row interface{ Scan(...any) error }, a *model.OrgAssignment) error {
	return row.Scan(&a.ID, &a.EmployeeID, &a.OrgUnitID, &a.OrgUnitName, &a.Position, &a.IsCurrent,
		&a.EffectiveDate, &a.EndDate, &a.CreatedAt)
}

func (r *OrgUnitRepository) Assign(ctx context.Context, orgUnitID, employeeID, position, effectiveDate string) (*model.OrgAssignment, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Lock the employee row so repeated assignments cannot create duplicate current rows.
	if err := tx.QueryRow(ctx, `SELECT id FROM employees WHERE id=$1 FOR UPDATE`, employeeID).Scan(new(string)); err != nil {
		return nil, err
	}
	var existingID string
	err = tx.QueryRow(ctx, `SELECT id FROM employee_org_assignments
		WHERE employee_id=$1 AND org_unit_id=$2 AND position=$3 AND effective_date=$4::date AND is_current
		FOR UPDATE`, employeeID, orgUnitID, position, effectiveDate).Scan(&existingID)
	if err == nil {
		assignment := new(model.OrgAssignment)
		if err = scanAssignment(tx.QueryRow(ctx, assignmentSelect+` WHERE a.id=$1`, existingID), assignment); err != nil {
			return nil, err
		}
		if err = tx.Commit(ctx); err != nil {
			return nil, err
		}
		return assignment, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	if _, err = tx.Exec(ctx, `UPDATE employee_org_assignments SET is_current=false, end_date=$2::date-1
		WHERE employee_id=$1 AND is_current`, employeeID, effectiveDate); err != nil {
		return nil, err
	}
	var id string
	if err = tx.QueryRow(ctx, `INSERT INTO employee_org_assignments
		(employee_id, org_unit_id, position, effective_date)
		VALUES ($1,$2,$3,$4::date) RETURNING id`, employeeID, orgUnitID, position, effectiveDate).Scan(&id); err != nil {
		return nil, err
	}
	assignment := new(model.OrgAssignment)
	if err = scanAssignment(tx.QueryRow(ctx, assignmentSelect+` WHERE a.id=$1`, id), assignment); err != nil {
		return nil, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return assignment, nil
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
