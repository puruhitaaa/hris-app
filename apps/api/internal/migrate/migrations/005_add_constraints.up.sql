-- Defense-in-depth CHECK constraints
-- These constraints are intentionally added as NOT VALID so legacy rows do not
-- block deployment. Validate them later with ALTER TABLE ... VALIDATE CONSTRAINT
-- after the existing data has been cleaned up.

-- Leave: days must be positive
ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_days_positive CHECK (days > 0) NOT VALID;

-- Leave: start_date must be <= end_date
ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_dates_order CHECK (start_date <= end_date) NOT VALID;

-- Payroll items: amounts must be non-negative
ALTER TABLE payroll_items ADD CONSTRAINT chk_payroll_gross_positive CHECK (gross_pay >= 0) NOT VALID;
ALTER TABLE payroll_items ADD CONSTRAINT chk_payroll_deductions_positive CHECK (total_deductions >= 0) NOT VALID;
ALTER TABLE payroll_items ADD CONSTRAINT chk_payroll_net_positive CHECK (net_pay >= 0) NOT VALID;

-- Competency: current_level must be <= the competency's max_level
CREATE FUNCTION employee_competency_level_within_max(p_competency_id UUID, p_current_level INT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
    SELECT c.max_level >= p_current_level
    FROM competencies c
    WHERE c.id = p_competency_id
$$;

ALTER TABLE employee_competencies
    ADD CONSTRAINT chk_competency_levels
    CHECK (employee_competency_level_within_max(competency_id, current_level))
    NOT VALID;

CREATE FUNCTION validate_competency_max_level()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM employee_competencies ec
        WHERE ec.competency_id = NEW.id
          AND ec.current_level > NEW.max_level
    ) THEN
        RAISE EXCEPTION 'competency max_level cannot be lower than an employee current_level';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER competencies_validate_max_level
BEFORE UPDATE OF max_level ON competencies
FOR EACH ROW EXECUTE FUNCTION validate_competency_max_level();

-- Attendance: hours_worked must be non-negative when set
ALTER TABLE attendance_records ADD CONSTRAINT chk_attendance_hours_nonneg CHECK (hours_worked IS NULL OR hours_worked >= 0) NOT VALID;
