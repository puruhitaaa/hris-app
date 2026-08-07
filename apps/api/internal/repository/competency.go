package repository

import (
	"context"
	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
)

type CompetencyRepository struct{ pool *pgxpool.Pool }

func NewCompetencyRepository(pool *pgxpool.Pool) *CompetencyRepository {
	return &CompetencyRepository{pool: pool}
}
func (r *CompetencyRepository) ListCategories(ctx context.Context) ([]model.CompetencyCategory, error) {
	rows, e := r.pool.Query(ctx, `SELECT id,name,description,created_at FROM competency_categories ORDER BY name`)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var o []model.CompetencyCategory
	for rows.Next() {
		var v model.CompetencyCategory
		if e = rows.Scan(&v.ID, &v.Name, &v.Description, &v.CreatedAt); e != nil {
			return nil, e
		}
		o = append(o, v)
	}
	return o, rows.Err()
}
func (r *CompetencyRepository) CreateCategory(ctx context.Context, v model.CompetencyCategory) (*model.CompetencyCategory, error) {
	var o model.CompetencyCategory
	e := r.pool.QueryRow(ctx, `INSERT INTO competency_categories(name,description) VALUES($1,$2) RETURNING id,name,description,created_at`, v.Name, v.Description).Scan(&o.ID, &o.Name, &o.Description, &o.CreatedAt)
	return &o, e
}
func (r *CompetencyRepository) List(ctx context.Context, category string) ([]model.Competency, error) {
	q := `SELECT id,category_id,name,description,max_level,created_at FROM competencies`
	args := []any{}
	if category != "" {
		q += ` WHERE category_id=$1`
		args = append(args, category)
	}
	q += ` ORDER BY name`
	rows, e := r.pool.Query(ctx, q, args...)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var o []model.Competency
	for rows.Next() {
		var v model.Competency
		if e = rows.Scan(&v.ID, &v.CategoryID, &v.Name, &v.Description, &v.MaxLevel, &v.CreatedAt); e != nil {
			return nil, e
		}
		o = append(o, v)
	}
	return o, rows.Err()
}
func (r *CompetencyRepository) Create(ctx context.Context, v model.Competency) (*model.Competency, error) {
	var o model.Competency
	e := r.pool.QueryRow(ctx, `INSERT INTO competencies(category_id,name,description) VALUES($1,$2,$3) RETURNING id,category_id,name,description,max_level,created_at`, v.CategoryID, v.Name, v.Description).Scan(&o.ID, &o.CategoryID, &o.Name, &o.Description, &o.MaxLevel, &o.CreatedAt)
	return &o, e
}
func (r *CompetencyRepository) Employee(ctx context.Context, id string) ([]model.EmployeeCompetency, error) {
	rows, e := r.pool.Query(ctx, `SELECT id,employee_id,competency_id,current_level,assessed_by,assessed_at,certification_name,certification_expiry FROM employee_competencies WHERE employee_id=$1 ORDER BY competency_id`, id)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var o []model.EmployeeCompetency
	for rows.Next() {
		var v model.EmployeeCompetency
		if e = rows.Scan(&v.ID, &v.EmployeeID, &v.CompetencyID, &v.CurrentLevel, &v.AssessedBy, &v.AssessedAt, &v.CertificationName, &v.CertificationExpiry); e != nil {
			return nil, e
		}
		o = append(o, v)
	}
	return o, rows.Err()
}
func (r *CompetencyRepository) UpsertEmployee(ctx context.Context, v model.EmployeeCompetency) (*model.EmployeeCompetency, error) {
	var o model.EmployeeCompetency
	e := r.pool.QueryRow(ctx, `INSERT INTO employee_competencies(employee_id,competency_id,current_level,assessed_by,assessed_at,certification_name,certification_expiry) VALUES($1,$2,$3,$4,now(),$5,$6) ON CONFLICT(employee_id,competency_id) DO UPDATE SET current_level=EXCLUDED.current_level,assessed_by=EXCLUDED.assessed_by,assessed_at=now(),certification_name=EXCLUDED.certification_name,certification_expiry=EXCLUDED.certification_expiry RETURNING id,employee_id,competency_id,current_level,assessed_by,assessed_at,certification_name,certification_expiry`, v.EmployeeID, v.CompetencyID, v.CurrentLevel, v.AssessedBy, v.CertificationName, v.CertificationExpiry).Scan(&o.ID, &o.EmployeeID, &o.CompetencyID, &o.CurrentLevel, &o.AssessedBy, &o.AssessedAt, &o.CertificationName, &o.CertificationExpiry)
	return &o, e
}
func (r *CompetencyRepository) Matrix(ctx context.Context, department, employee string) ([]model.CompetencyMatrixRow, error) {
	q := `SELECT e.id,e.first_name||' '||e.last_name,e.employee_number,ou.name,c.id,c.name,c.category_id,ec.current_level FROM employees e LEFT JOIN employee_org_assignments eo ON eo.employee_id=e.id AND eo.is_current=true LEFT JOIN organizational_units ou ON ou.id=eo.org_unit_id CROSS JOIN competencies c LEFT JOIN employee_competencies ec ON ec.employee_id=e.id AND ec.competency_id=c.id WHERE e.status='active'`
	args := []any{}
	if department != "" {
		args = append(args, department)
		q += ` AND ou.name=$` + num(len(args))
	}
	if employee != "" {
		args = append(args, employee)
		q += ` AND e.id=$` + num(len(args))
	}
	q += ` ORDER BY e.employee_number,c.name`
	rows, e2 := r.pool.Query(ctx, q, args...)
	if e2 != nil {
		return nil, e2
	}
	defer rows.Close()
	m := map[string]int{}
	var out []model.CompetencyMatrixRow
	for rows.Next() {
		var id, name, num string
		var dept *string
		var item model.CompetencyMatrixItem
		var level *int
		if e2 = rows.Scan(&id, &name, &num, &dept, &item.CompetencyID, &item.CompetencyName, &item.CategoryID, &level); e2 != nil {
			return nil, e2
		}
		i, ok := m[id]
		if !ok {
			out = append(out, model.CompetencyMatrixRow{EmployeeID: id, EmployeeName: name, EmployeeNumber: num, Department: dept})
			i = len(out) - 1
			m[id] = i
		}
		item.Level = level
		out[i].Competencies = append(out[i].Competencies, item)
	}
	return out, rows.Err()
}
