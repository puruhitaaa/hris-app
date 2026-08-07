DROP TRIGGER IF EXISTS users_update_timestamp ON users;
DROP TRIGGER IF EXISTS payroll_items_update_timestamp ON payroll_items;
DROP TRIGGER IF EXISTS payroll_runs_update_timestamp ON payroll_runs;
DROP TRIGGER IF EXISTS employee_movements_update_timestamp ON employee_movements;
DROP TRIGGER IF EXISTS attendance_corrections_update_timestamp ON attendance_corrections;
DROP TRIGGER IF EXISTS attendance_records_update_timestamp ON attendance_records;
DROP TRIGGER IF EXISTS leave_requests_update_timestamp ON leave_requests;
DROP TRIGGER IF EXISTS employee_leave_balances_update_timestamp ON employee_leave_balances;
DROP TRIGGER IF EXISTS leave_types_update_timestamp ON leave_types;
DROP TRIGGER IF EXISTS employee_competencies_update_timestamp ON employee_competencies;
DROP TRIGGER IF EXISTS shift_patterns_update_timestamp ON shift_patterns;
DROP TRIGGER IF EXISTS organizational_units_update_timestamp ON organizational_units;
DROP TRIGGER IF EXISTS employees_update_timestamp ON employees;

DROP FUNCTION update_timestamp();

DROP TABLE audit_logs;
DROP TABLE payroll_items;
DROP TABLE payroll_runs;
DROP TABLE employee_movements;
DROP TABLE company_holidays;
DROP TABLE attendance_corrections;
DROP TABLE attendance_records;
DROP TABLE leave_requests;
DROP TABLE employee_leave_balances;
DROP TABLE leave_types;
DROP TABLE employee_competencies;
DROP TABLE competencies;
DROP TABLE competency_categories;
DROP TABLE shift_rosters;
DROP TABLE employee_shift_assignments;
DROP TABLE shift_patterns;
DROP TABLE employee_org_assignments;
DROP TABLE organizational_units;
DROP TABLE employees;

DROP TYPE movement_type;
DROP TYPE payroll_status;
DROP TYPE approval_status;
DROP TYPE attendance_status;
DROP TYPE employment_status;
ALTER TABLE users DROP COLUMN is_active;
ALTER TABLE users DROP COLUMN role;

DROP TYPE user_role;
