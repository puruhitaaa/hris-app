package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AttendanceRepository struct{ pool *pgxpool.Pool }

func NewAttendanceRepository(pool *pgxpool.Pool) *AttendanceRepository {
	return &AttendanceRepository{pool: pool}
}

const attendanceFrom = `
	FROM attendance_records a
	JOIN employees e ON e.id = a.employee_id
	LEFT JOIN employee_org_assignments ea ON ea.employee_id = e.id AND ea.is_current
	LEFT JOIN organizational_units ou ON ou.id = ea.org_unit_id`

const attendanceColumns = `a.id, a.employee_id, e.first_name || ' ' || e.last_name,
	e.employee_number, a.attendance_date::text, a.clock_in::text, a.clock_out::text,
	a.status::text, a.hours_worked, a.overtime_hours, a.notes`

func scanAttendance(row interface{ Scan(...any) error }, v *model.AttendanceRecord) error {
	return row.Scan(&v.ID, &v.EmployeeID, &v.EmployeeName, &v.EmployeeNumber,
		&v.AttendanceDate, &v.ClockIn, &v.ClockOut, &v.Status, &v.HoursWorked,
		&v.OvertimeHours, &v.Notes)
}

func (r *AttendanceRepository) FindTodayByEmployee(ctx context.Context, employeeID string) (*model.AttendanceRecord, error) {
	v := new(model.AttendanceRecord)
	err := scanAttendance(r.pool.QueryRow(ctx, `SELECT `+attendanceColumns+attendanceFrom+`
		WHERE a.employee_id=$1 AND a.attendance_date=CURRENT_DATE`, employeeID), v)
	if err != nil {
		return nil, err
	}
	return v, nil
}

func (r *AttendanceRepository) findByID(ctx context.Context, id string) (*model.AttendanceRecord, error) {
	v := new(model.AttendanceRecord)
	if err := scanAttendance(r.pool.QueryRow(ctx, `SELECT `+attendanceColumns+attendanceFrom+` WHERE a.id=$1`, id), v); err != nil {
		return nil, err
	}
	return v, nil
}

func (r *AttendanceRepository) ClockIn(ctx context.Context, employeeID string) (*model.AttendanceRecord, error) {
	var id string
	if err := r.pool.QueryRow(ctx, `INSERT INTO attendance_records(employee_id, attendance_date, clock_in, status)
		VALUES($1, CURRENT_DATE, now(), 'present') RETURNING id`, employeeID).Scan(&id); err != nil {
		return nil, err
	}
	return r.findByID(ctx, id)
}

func (r *AttendanceRepository) ClockOut(ctx context.Context, employeeID string) (*model.AttendanceRecord, error) {
	var id string
	err := r.pool.QueryRow(ctx, `UPDATE attendance_records
		SET clock_out=now(),
			hours_worked=ROUND((EXTRACT(EPOCH FROM (now()-clock_in))/3600)::numeric, 2),
			overtime_hours=GREATEST(ROUND((EXTRACT(EPOCH FROM (now()-clock_in))/3600 - 8)::numeric, 2), 0)
		WHERE employee_id=$1 AND attendance_date=CURRENT_DATE AND clock_out IS NULL
		RETURNING id`, employeeID).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.findByID(ctx, id)
}

func (r *AttendanceRepository) ListMy(ctx context.Context, employeeID, from, to string) ([]model.AttendanceRecord, error) {
	return r.list(ctx, `a.employee_id=$3`, []any{from, to, employeeID}, 4, 5)
}

func (r *AttendanceRepository) ListTeam(ctx context.Context, employeeIDs []string, from, to string) ([]model.AttendanceRecord, error) {
	where := `TRUE`
	args := []any{from, to}
	if employeeIDs != nil && len(employeeIDs) == 0 {
		where = `FALSE`
	} else if len(employeeIDs) > 0 {
		placeholders := make([]string, len(employeeIDs))
		for i, id := range employeeIDs {
			args = append(args, id)
			placeholders[i] = fmt.Sprintf("$%d", i+3)
		}
		where = `a.employee_id IN (` + joinStrings(placeholders, ",") + `)`
	}
	return r.list(ctx, where, args, 0, 0)
}

func (r *AttendanceRepository) ListAll(ctx context.Context, from, to, department, status, employeeID string, limit, offset int) ([]model.AttendanceRecord, error) {
	q := `SELECT ` + attendanceColumns + attendanceFrom + `
		WHERE ($1='' OR a.attendance_date >= NULLIF($1,'')::date)
		AND ($2='' OR a.attendance_date <= NULLIF($2,'')::date)
		AND ($3='' OR ou.name=$3 OR ou.id::text=$3)
		AND ($4='' OR a.status::text=$4)
		AND ($5='' OR a.employee_id=NULLIF($5,'')::uuid)
		ORDER BY a.attendance_date DESC, e.last_name, e.first_name
		LIMIT $6 OFFSET $7`
	return r.query(ctx, q, []any{from, to, department, status, employeeID, limit, offset})
}

func (r *AttendanceRepository) list(ctx context.Context, extra string, args []any, _, _ int) ([]model.AttendanceRecord, error) {
	q := `SELECT ` + attendanceColumns + attendanceFrom + `
		WHERE ($1='' OR a.attendance_date >= NULLIF($1,'')::date)
		AND ($2='' OR a.attendance_date <= NULLIF($2,'')::date) AND ` + extra + `
		ORDER BY a.attendance_date DESC, e.last_name, e.first_name`
	return r.query(ctx, q, args)
}

func (r *AttendanceRepository) query(ctx context.Context, q string, args []any) ([]model.AttendanceRecord, error) {
	rows, err := r.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.AttendanceRecord, 0)
	for rows.Next() {
		var v model.AttendanceRecord
		if err := scanAttendance(rows, &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

const correctionFrom = `
	FROM attendance_corrections c
	JOIN employees e ON e.id = c.requested_by`

const correctionColumns = `c.id, c.attendance_record_id, c.requested_by,
	e.first_name || ' ' || e.last_name, c.original_clock_in::text, c.original_clock_out::text,
	c.requested_clock_in::text, c.requested_clock_out::text, c.reason, c.status::text,
	c.reviewed_by::text, c.reviewed_at::text, c.review_comment`

func scanCorrection(row interface{ Scan(...any) error }, v *model.AttendanceCorrection) error {
	return row.Scan(&v.ID, &v.AttendanceRecordID, &v.RequestedBy, &v.EmployeeName,
		&v.OriginalClockIn, &v.OriginalClockOut, &v.RequestedClockIn, &v.RequestedClockOut,
		&v.Reason, &v.Status, &v.ReviewedBy, &v.ReviewedAt, &v.ReviewComment)
}

func (r *AttendanceRepository) findCorrection(ctx context.Context, id string) (*model.AttendanceCorrection, error) {
	v := new(model.AttendanceCorrection)
	if err := scanCorrection(r.pool.QueryRow(ctx, `SELECT `+correctionColumns+correctionFrom+` WHERE c.id=$1`, id), v); err != nil {
		return nil, err
	}
	return v, nil
}

func (r *AttendanceRepository) FindCorrection(ctx context.Context, id string) (*model.AttendanceCorrection, error) {
	return r.findCorrection(ctx, id)
}

func (r *AttendanceRepository) CreateCorrection(ctx context.Context, c *model.AttendanceCorrection) (*model.AttendanceCorrection, error) {
	var id string
	err := r.pool.QueryRow(ctx, `INSERT INTO attendance_corrections
		(attendance_record_id, requested_by, original_clock_in, original_clock_out,
		 requested_clock_in, requested_clock_out, reason)
		SELECT a.id, a.employee_id, a.clock_in, a.clock_out, $2::timestamptz, $3::timestamptz, $4
		FROM attendance_records a WHERE a.id=$1 AND a.employee_id=$5
		RETURNING id`, c.AttendanceRecordID, nullableString(c.RequestedClockIn), nullableString(c.RequestedClockOut), c.Reason, c.RequestedBy).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("attendance record not found or access denied: %w", err)
		}
		return nil, err
	}
	return r.findCorrection(ctx, id)
}

func (r *AttendanceRepository) ListCorrections(ctx context.Context, status, employeeID string) ([]model.AttendanceCorrection, error) {
	q := `SELECT ` + correctionColumns + correctionFrom + ` WHERE ($1='' OR c.status::text=$1) AND ($2='' OR c.requested_by=NULLIF($2,'')::uuid) ORDER BY c.created_at DESC`
	rows, err := r.pool.Query(ctx, q, status, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.AttendanceCorrection, 0)
	for rows.Next() {
		var v model.AttendanceCorrection
		if err := scanCorrection(rows, &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (r *AttendanceRepository) ApproveCorrection(ctx context.Context, id, reviewedBy, comment string) (*model.AttendanceCorrection, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var recordID string
	var origIn, origOut, requestedIn, requestedOut *string
	err = tx.QueryRow(ctx, `UPDATE attendance_corrections SET status='approved', reviewed_by=$2,
		reviewed_at=now(), review_comment=$3
		WHERE id=$1 AND status='pending'
		RETURNING attendance_record_id, original_clock_in::text, original_clock_out::text,
		requested_clock_in::text, requested_clock_out::text`, id, reviewedBy, comment).
		Scan(&recordID, &origIn, &origOut, &requestedIn, &requestedOut)
	if err != nil {
		return nil, err
	}
	// COALESCE with originals so partial corrections don't wipe existing values.
	if _, err = tx.Exec(ctx, `UPDATE attendance_records SET
		clock_in=COALESCE($2::timestamptz, clock_in),
		clock_out=COALESCE($3::timestamptz, clock_out),
		hours_worked=CASE
			WHEN $2::timestamptz IS NOT NULL AND $3::timestamptz IS NOT NULL
			THEN ROUND((EXTRACT(EPOCH FROM ($3::timestamptz-$2::timestamptz))/3600)::numeric, 2)
			ELSE hours_worked END,
		overtime_hours=CASE
			WHEN $2::timestamptz IS NOT NULL AND $3::timestamptz IS NOT NULL
			THEN GREATEST(ROUND((EXTRACT(EPOCH FROM ($3::timestamptz-$2::timestamptz))/3600 - 8)::numeric, 2), 0)
			ELSE overtime_hours END
		WHERE id=$1`, recordID, requestedIn, requestedOut); err != nil {
		return nil, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return r.findCorrection(ctx, id)
}

func (r *AttendanceRepository) RejectCorrection(ctx context.Context, id, reviewedBy, comment string) (*model.AttendanceCorrection, error) {
	var updatedID string
	err := r.pool.QueryRow(ctx, `UPDATE attendance_corrections SET status='rejected', reviewed_by=$2,
		reviewed_at=now(), review_comment=$3 WHERE id=$1 AND status='pending'
		RETURNING id`, id, reviewedBy, comment).Scan(&updatedID)
	if err != nil {
		return nil, err
	}
	return r.findCorrection(ctx, updatedID)
}

func (r *AttendanceRepository) ListHolidays(ctx context.Context) ([]model.Holiday, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, holiday_date::text, is_recurring FROM company_holidays ORDER BY holiday_date, name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Holiday, 0)
	for rows.Next() {
		var h model.Holiday
		if err := rows.Scan(&h.ID, &h.Name, &h.HolidayDate, &h.IsRecurring); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

func (r *AttendanceRepository) CreateHoliday(ctx context.Context, h *model.Holiday) (*model.Holiday, error) {
	out := new(model.Holiday)
	err := r.pool.QueryRow(ctx, `INSERT INTO company_holidays(name, holiday_date, is_recurring)
		VALUES($1,$2,$3) RETURNING id,name,holiday_date::text,is_recurring`, h.Name, h.HolidayDate, h.IsRecurring).
		Scan(&out.ID, &out.Name, &out.HolidayDate, &out.IsRecurring)
	return out, err
}

func (r *AttendanceRepository) DeleteHoliday(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM company_holidays WHERE id=$1`, id)
	return err
}

func nullableString(s *string) any {
	if s == nil || *s == "" {
		return nil
	}
	return *s
}

func joinStrings(values []string, separator string) string {
	result := ""
	for i, value := range values {
		if i > 0 {
			result += separator
		}
		result += value
	}
	return result
}
