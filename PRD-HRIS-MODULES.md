# PRD: HRIS Application — Full Module Specification

**Version:** 1.0
**Date:** 2026-08-07
**Status:** Ready for Agent Triage

---

## Problem Statement

Small-to-medium enterprises (SMEs) managing 50–500 employees lack an integrated, affordable HRIS that unifies employee data, attendance tracking, payroll processing, and reporting into a single coherent system. Current friction:

- **Fragmented tools**: HR teams juggle spreadsheets for attendance, separate payroll software, and manual leave tracking — leading to data silos, duplicated entry, and reconciliation errors.
- **No single source of truth**: Employee profiles live in one system, org charts in another, shift assignments in spreadsheets. Onboarding a new employee requires touching 4+ tools.
- **Payroll errors**: Manual attendance-to-payroll transfer introduces calculation mistakes. Overtime, shift differentials, and leave deductions are computed by hand.
- **Compliance risk**: No audit trail for attendance corrections, leave approvals, or payroll changes. Regulatory reporting (payslips, tax summaries) requires manual compilation.
- **Scalability ceiling**: Spreadsheets break down past ~100 employees. No role-based access means sensitive payroll data is exposed to anyone with file access.

**Business impact**: 15–20 hours/week of HR staff time lost to manual reconciliation, 2–5% payroll error rate, and inability to produce compliant reports on demand.

---

## Solution

Build four integrated HRIS modules on the existing greenfield stack (Go API + React frontend + PostgreSQL):

1. **Master Data** — Centralized employee profiles, organizational structure, shift definitions, competency frameworks, leave policies, and role-based user management.
2. **Attendance Management** — Calendar-based attendance tracking, real-time monitoring dashboards, and correction workflows with approval chains.
3. **Payroll** — Employee movement tracking (promotions, transfers, salary changes) and automated payroll processing with configurable pay components.
4. **Reports** — Generated payslips and payroll summary reports with export capabilities.

The system integrates into the existing product experience via the TanStack Router frontend consuming the Go REST API, using the established JWT auth + refresh token rotation pattern, pgx direct-SQL data access, and shadcn/Base UI component library.

---

## End-to-End User Flows

### Flow 1: Employee Onboarding (Master Data)

```
Admin creates user account
  → Assigns role (admin/hr/manager/employee)
  → Fills employee profile (personal info, job details, org unit)
  → Assigns to organizational unit
  → Assigns shift pattern
  → Assigns competency requirements
  → Employee account activated
  → Employee can log in and view own profile
```

**Happy path:** Admin creates → profile complete → employee logs in.
**Edge cases:** Duplicate email → 409 conflict. Missing required fields → 400 validation error. Employee already has active profile → reject duplicate.
**Permissions:** Admin/HR can create/edit all profiles. Manager can view/edit direct reports. Employee can view own profile only.

### Flow 2: Attendance Tracking (Attendance Management)

```
Employee clocks in (web/mobile)
  → System records timestamp + location (if configured)
  → Attendance record created with status "present"

End of day:
  → If no clock-out → auto-close at shift end time
  → If clock-out > shift end → overtime flagged

Manager reviews daily attendance
  → Sees team attendance dashboard
  → Can flag records for correction

Employee requests correction
  → Submits correction request with reason
  → Manager reviews → approves/rejects
  → If approved → attendance record updated + audit log
```

**Happy path:** Clock in → clock out → record saved.
**Edge cases:** Double clock-in → reject or update. Clock-in before shift start → early arrival flagged. Network failure → offline queue (future scope). Missing clock-out → auto-close + notification.
**Permissions:** Employee clocks own attendance. Manager views team. Admin/HR views all. Corrections require manager approval.

### Flow 3: Leave Management (Master Data + Attendance)

```
Employee requests leave
  → Selects leave type (annual, sick, personal, etc.)
  → Selects dates → system checks balance
  → If balance sufficient → request submitted
  → Manager notified

Manager reviews
  → Sees impact on team coverage
  → Approves/rejects with comment
  → If approved → leave balance deducted
  → Attendance calendar updated
  → Employee notified

Employee cancels leave (if not yet taken)
  → Manager approves cancellation
  → Balance restored
```

**Happy path:** Request → approve → balance deducted.
**Edge cases:** Insufficient balance → reject with balance info. Overlapping leave requests → warn. Half-day leave → partial deduction. Manager absent → delegation chain. Past-date leave → reject.
**Permissions:** Employee requests own leave. Manager approves team. Admin/HR overrides any.

### Flow 4: Payroll Processing (Payroll)

```
HR initiates payroll run
  → Selects pay period
  → System pulls attendance data for period
  → System pulls employee movements (promotions, transfers)
  → Calculates base salary + overtime + shift differentials
  → Deducts leave (unpaid) and absences
  → Applies tax and statutory deductions
  → Generates draft payroll

HR reviews draft
  → Sees per-employee breakdown
  → Can override individual amounts with reason
  → Approves payroll run

Payroll finalized
  → Payslips generated
  → Audit trail recorded
  → Reports available for export
```

**Happy path:** Initiate → calculate → review → approve → finalize.
**Edge cases:** Employee joined mid-period → prorated. Employee terminated → final pay calculation. Attendance data missing → warning + manual entry. Calculation override requires justification.
**Permissions:** HR initiates/processes. Admin approves. Employee views own payslip.

### Flow 5: Payslip & Report Generation (Reports)

```
Employee views payslip
  → Selects pay period
  → Sees formatted payslip with all components
  → Can download/print (PDF future scope)

HR generates payroll summary
  → Selects period + filters (department, cost center)
  → Sees aggregated report
  → Can export (CSV/PDF future scope)
```

**Permissions:** Employee sees own. HR/Admin sees all. Manager sees team summary.

---

## User Stories

### Module 1: Master Data — Profile

1. As an **admin**, I want to create a new employee profile with personal details (name, date of birth, gender, phone, address, emergency contact), so that employee information is centrally stored.
2. As an **admin**, I want to edit any employee's profile, so that information stays current.
3. As an **HR user**, I want to view all employee profiles in a searchable, filterable list, so that I can quickly locate employee information.
4. As an **employee**, I want to view my own profile, so that I can verify my information is correct.
5. As an **employee**, I want to request a profile update (address, phone, bank details) with HR approval, so that changes are audited.
6. As an **admin**, I want to deactivate an employee profile (without deleting), so that terminated employees are archived but history is preserved.
7. As an **HR user**, I want to see employment history (hire date, position changes, department transfers) on a profile, so that I have a complete record.
8. As an **admin**, I want to assign an employee number (auto-generated or manual), so that each employee has a unique identifier.

### Module 1: Master Data — Organization

9. As an **admin**, I want to define organizational units (company → division → department → team), so that the org structure is represented.
10. As an **admin**, I want to assign employees to organizational units, so that reporting hierarchies are established.
11. As an **admin**, I want to set a manager for each organizational unit, so that approval chains are defined.
12. As a **manager**, I want to view my team's org chart, so that I can see reporting relationships.
13. As an **admin**, I want to restructure organizational units (merge, split, rename), so that the org structure can evolve.
14. As an **HR user**, I want to see headcount per organizational unit, so that I can monitor staffing levels.

### Module 1: Master Data — Shift

15. As an **admin**, I want to define shift patterns (e.g., Morning 06:00-14:00, Afternoon 14:00-22:00, Night 22:00-06:00), so that work schedules are standardized.
16. As an **admin**, I want to assign shift patterns to employees or organizational units, so that scheduling is consistent.
17. As an **admin**, I want to create shift rosters (weekly/monthly assignments), so that daily coverage is planned.
18. As a **manager**, I want to view my team's shift schedule, so that I can plan daily operations.
19. As an **employee**, I want to view my assigned shift, so that I know my work schedule.
20. As an **admin**, I want to modify shift assignments for specific dates (holidays, special operations), so that exceptions are handled.

### Module 1: Master Data — Competency

21. As an **admin**, I want to define competency categories (technical, behavioral, leadership), so that skills are organized.
22. As an **admin**, I want to define individual competencies with proficiency levels (1-5), so that skill requirements are measurable.
23. As an **admin**, I want to assign competency requirements to positions/roles, so that job requirements are defined.
24. As a **manager**, I want to assess my team members' competency levels, so that skill gaps are identified.
25. As an **HR user**, I want to see a competency matrix (employees × competencies), so that training needs are visible.
26. As an **admin**, I want to track competency certifications and expiry dates, so that compliance is maintained.

### Module 1: Master Data — Leave

27. As an **admin**, I want to define leave types (annual, sick, personal, maternity/paternity, unpaid) with rules (accrual rate, max balance, carryover policy), so that leave policies are codified.
28. As an **admin**, I want to set leave balances per employee (initial allocation + accrual), so that entitlements are tracked.
29. As an **employee**, I want to view my leave balance by type, so that I know my entitlements.
30. As an **employee**, I want to apply for leave with date range and reason, so that my absence is formally requested.
31. As a **manager**, I want to see pending leave requests with team coverage impact, so that I can make informed approval decisions.
32. As a **manager**, I want to approve or reject leave requests with comments, so that the decision is documented.
33. As an **admin**, I want to override leave balances (manual adjustment), so that exceptions are handled.
34. As an **HR user**, I want to generate a leave report (by type, department, period), so that absence patterns are analyzed.

### Module 1: Master Data — User Management

35. As an **admin**, I want to create user accounts with roles (admin, hr, manager, employee), so that access is role-based.
36. As an **admin**, I want to assign multiple roles to a user, so that cross-functional access is possible.
37. As an **admin**, I want to deactivate user accounts, so that access is revoked immediately upon termination.
38. As an **admin**, I want to view audit logs of user actions, so that accountability is maintained.
39. As a **user**, I want to change my password, so that account security is maintained.
40. As an **admin**, I want to reset a user's password, so that locked-out users regain access.
41. As an **admin**, I want to configure session timeouts and password policies, so that security standards are enforced.

### Module 2: Attendance Management — Calendar

42. As an **employee**, I want to view my attendance calendar (monthly/weekly), so that I can see my attendance history.
43. As an **employee**, I want to clock in and clock out via the web interface, so that my attendance is recorded.
44. As an **employee**, I want to see my attendance status (present, absent, late, leave, holiday) for each day, so that I have visibility.
45. As a **manager**, I want to view my team's attendance calendar, so that I can monitor team presence.
46. As an **admin**, I want to define company holidays and non-working days, so that they are excluded from attendance calculations.
47. As an **employee**, I want to see upcoming holidays and my remaining work days, so that I can plan.

### Module 2: Attendance Management — Monitoring

48. As a **manager**, I want to see a real-time dashboard of today's team attendance (who's in, who's out, who's late), so that I can manage daily operations.
49. As an **HR user**, I want to see attendance summaries by department/period, so that trends are identified.
50. As an **admin**, I want to see organization-wide attendance metrics (average attendance rate, chronic absenteeism flags), so that HR policy is informed.
51. As a **manager**, I want to receive notifications when team members are absent without leave, so that issues are addressed promptly.

### Module 2: Attendance Management — Correction

52. As an **employee**, I want to request an attendance correction (e.g., forgot to clock in/out), so that my record is accurate.
53. As an **employee**, I want to provide a reason and supporting evidence for corrections, so that requests are justified.
54. As a **manager**, I want to review correction requests with the original and requested data side-by-side, so that I can make informed decisions.
55. As a **manager**, I want to approve or reject corrections with comments, so that decisions are documented.
56. As an **admin**, I want to see an audit trail of all attendance corrections, so that integrity is maintained.
57. As an **HR user**, I want to bulk-process attendance corrections, so that efficiency is maintained during system rollout.

### Module 3: Payroll — Employee Movement

58. As an **HR user**, I want to record employee movements (promotion, demotion, transfer, salary adjustment), so that changes are tracked before payroll.
59. As an **HR user**, I want to set effective dates for movements, so that payroll calculations use the correct salary for each period.
60. As an **HR user**, I want to view an employee's movement history, so that compensation changes are transparent.
61. As an **admin**, I want to approve salary movements above a threshold, so that compensation changes are authorized.
62. As a **manager**, I want to initiate movement requests for my direct reports, so that HR is notified of proposed changes.

### Module 3: Payroll — Processing

63. As an **HR user**, I want to initiate a payroll run for a specific pay period, so that employees are paid on time.
64. As an **HR user**, I want the system to automatically pull attendance data, leave records, and movements for the period, so that manual data entry is eliminated.
65. As an **HR user**, I want configurable pay components (basic salary, allowances, overtime, bonuses, deductions), so that compensation structures are flexible.
66. As an **HR user**, I want to preview calculated amounts before finalizing, so that errors are caught.
67. As an **HR user**, I want to override individual calculation results with a justification, so that exceptions are handled.
68. As an **admin**, I want to approve finalized payroll runs, so that payments are authorized.
69. As an **HR user**, I want to lock a payroll run after approval, so that changes are prevented.
70. As an **employee**, I want to view my payslip for any completed pay period, so that I understand my compensation.

### Module 4: Reports — Payslip

71. As an **employee**, I want to view my payslip with all earnings and deductions broken down, so that I understand my pay.
72. As an **employee**, I want to download my payslip as a printable document, so that I have a personal copy.
73. As an **HR user**, I want to generate payslips for all employees in a pay period, so that distribution is efficient.
74. As an **admin**, I want to see payslip delivery status (viewed, downloaded), so that distribution compliance is tracked.

### Module 4: Reports — Payroll Summary

75. As an **HR user**, I want to generate a payroll summary report by department, showing total compensation, headcount, and averages, so that budget analysis is supported.
76. As an **HR user**, I want to generate a payroll summary by cost center, so that cost allocation is tracked.
77. As an **admin**, I want to export payroll reports (CSV, PDF), so that they can be shared with finance and leadership.
78. As an **HR user**, I want to compare payroll costs across periods, so that trends are identified.
79. As a **manager**, I want to view a team payroll summary (without individual salaries, only aggregates), so that I can manage my budget.
80. As an **admin**, I want to generate statutory reports (tax, social security contributions), so that regulatory compliance is met.

---

## Implementation Decisions

### Architecture Overview

```
┌─────────────────────────────────────────────────┐
│                    Frontend                       │
│  React 19 + TanStack Router/Start + Vite         │
│  shadcn/Base UI + Tailwind CSS v4                │
│  @tanstack/react-query (server state)            │
│  Zustand (client state, if needed)               │
└──────────────────────┬──────────────────────────┘
                       │ REST API (JSON)
                       ▼
┌─────────────────────────────────────────────────┐
│                    Backend                        │
│  Go 1.25 + chi v5 + pgx v5 (no ORM)             │
│  Layered: handler → repository → SQL             │
│  JWT auth (HS256) + role-based middleware         │
└──────────────────────┬──────────────────────────┘
                       │ pgxpool
                       ▼
┌─────────────────────────────────────────────────┐
│                  PostgreSQL 16                    │
│  golang-migrate SQL files                        │
│  UUID PKs, TIMESTAMPTZ, soft deletes             │
└─────────────────────────────────────────────────┘
```

**Backend notes:**
- **JWT claims**: The `Claims` struct must include `Role string` (json:"role"). On login/register/refresh, look up the user's role from the database and embed it in the token. The role middleware reads it from context without a DB call. Note: role changes take effect only after token refresh.

### Database Schema Design

#### New Enums (PostgreSQL `CREATE TYPE`)

```sql
-- Roles
CREATE TYPE user_role AS ENUM ('admin', 'hr', 'manager', 'employee');

-- Employee status
CREATE TYPE employment_status AS ENUM ('active', 'inactive', 'terminated', 'on_leave');

-- Attendance
CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'late', 'early_departure', 'leave', 'holiday', 'weekend');

-- Leave
CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

-- Payroll
CREATE TYPE payroll_status AS ENUM ('draft', 'processing', 'pending_approval', 'approved', 'locked', 'cancelled');

-- Movement
CREATE TYPE movement_type AS ENUM ('promotion', 'demotion', 'transfer', 'salary_adjustment', 'hire', 'termination');
```

#### Core Tables

```sql
-- 1. Employee Profile (extends users)
CREATE TABLE employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    employee_number VARCHAR(20) UNIQUE NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    date_of_birth DATE,
    gender VARCHAR(20),
    phone VARCHAR(20),
    address TEXT,
    emergency_contact_name VARCHAR(100),
    emergency_contact_phone VARCHAR(20),
    hire_date DATE NOT NULL,
    status employment_status NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Organization Structure
CREATE TABLE organizational_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    parent_id UUID REFERENCES organizational_units(id),
    manager_id UUID REFERENCES employees(id),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Employee-Org assignment (history)
CREATE TABLE employee_org_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    org_unit_id UUID NOT NULL REFERENCES organizational_units(id),
    position VARCHAR(100) NOT NULL,
    is_current BOOLEAN NOT NULL DEFAULT true,
    effective_date DATE NOT NULL,
    end_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Shift patterns
CREATE TABLE shift_patterns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Employee shift assignments
CREATE TABLE employee_shift_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    shift_pattern_id UUID NOT NULL REFERENCES shift_patterns(id),
    effective_date DATE NOT NULL,
    end_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Shift roster (daily overrides)
CREATE TABLE shift_rosters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    shift_pattern_id UUID NOT NULL REFERENCES shift_patterns(id),
    roster_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(employee_id, roster_date)
);

-- 7. Competencies
CREATE TABLE competency_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE competencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES competency_categories(id),
    name VARCHAR(200) NOT NULL,
    description TEXT,
    max_level INT NOT NULL DEFAULT 5,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE employee_competencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    competency_id UUID NOT NULL REFERENCES competencies(id),
    current_level INT NOT NULL DEFAULT 0,
    assessed_by UUID REFERENCES employees(id),
    assessed_at TIMESTAMPTZ,
    certification_name VARCHAR(200),
    certification_expiry DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(employee_id, competency_id)
);

-- 8. Leave types and balances
CREATE TABLE leave_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) UNIQUE NOT NULL,
    accrual_rate DECIMAL(5,2), -- days per month
    max_balance INT,
    carryover_allowed BOOLEAN NOT NULL DEFAULT false,
    max_carryover INT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE employee_leave_balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    leave_type_id UUID NOT NULL REFERENCES leave_types(id),
    year INT NOT NULL,
    balance DECIMAL(5,2) NOT NULL DEFAULT 0,
    used DECIMAL(5,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(employee_id, leave_type_id, year)
);

CREATE TABLE leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    leave_type_id UUID NOT NULL REFERENCES leave_types(id),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    days DECIMAL(5,2) NOT NULL,
    reason TEXT,
    status approval_status NOT NULL DEFAULT 'pending',
    approved_by UUID REFERENCES employees(id),
    approved_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Attendance
CREATE TABLE attendance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    attendance_date DATE NOT NULL,
    clock_in TIMESTAMPTZ,
    clock_out TIMESTAMPTZ,
    status attendance_status NOT NULL DEFAULT 'present',
    hours_worked DECIMAL(5,2),
    overtime_hours DECIMAL(5,2) DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(employee_id, attendance_date)
);

CREATE TABLE attendance_corrections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attendance_record_id UUID NOT NULL REFERENCES attendance_records(id) ON DELETE RESTRICT,
    requested_by UUID NOT NULL REFERENCES employees(id),
    original_clock_in TIMESTAMPTZ,
    original_clock_out TIMESTAMPTZ,
    requested_clock_in TIMESTAMPTZ,
    requested_clock_out TIMESTAMPTZ,
    reason TEXT NOT NULL,
    status approval_status NOT NULL DEFAULT 'pending', -- reuse approval_status enum
    reviewed_by UUID REFERENCES employees(id),
    reviewed_at TIMESTAMPTZ,
    review_comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Company holidays
CREATE TABLE company_holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    holiday_date DATE NOT NULL UNIQUE,
    is_recurring BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Employee movements (for payroll)
CREATE TABLE employee_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    movement_type movement_type NOT NULL,
    effective_date DATE NOT NULL,
    old_value JSONB, -- previous salary, position, department
    new_value JSONB NOT NULL, -- new salary, position, department
    reason TEXT,
    requested_by UUID REFERENCES employees(id),
    approved_by UUID REFERENCES employees(id),
    status approval_status NOT NULL DEFAULT 'pending', -- reuse
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. Payroll
CREATE TABLE payroll_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    status payroll_status NOT NULL DEFAULT 'draft',
    total_employees INT DEFAULT 0,
    total_gross DECIMAL(15,2) DEFAULT 0,
    total_deductions DECIMAL(15,2) DEFAULT 0,
    total_net DECIMAL(15,2) DEFAULT 0,
    processed_by UUID REFERENCES employees(id),
    approved_by UUID REFERENCES employees(id),
    approved_at TIMESTAMPTZ,
    locked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payroll_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payroll_run_id UUID NOT NULL REFERENCES payroll_runs(id),
    employee_id UUID NOT NULL REFERENCES employees(id),
    base_salary DECIMAL(15,2) NOT NULL,
    overtime_pay DECIMAL(15,2) DEFAULT 0,
    shift_allowance DECIMAL(15,2) DEFAULT 0,
    bonus DECIMAL(15,2) DEFAULT 0,
    other_earnings DECIMAL(15,2) DEFAULT 0,
    gross_pay DECIMAL(15,2) NOT NULL,
    tax_deduction DECIMAL(15,2) DEFAULT 0,
    social_security DECIMAL(15,2) DEFAULT 0,
    other_deductions DECIMAL(15,2) DEFAULT 0,
    total_deductions DECIMAL(15,2) NOT NULL,
    net_pay DECIMAL(15,2) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(payroll_run_id, employee_id)
);

-- 13. User roles (extend existing users table)
ALTER TABLE users ADD COLUMN role user_role NOT NULL DEFAULT 'employee';
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;

-- 14. Audit log
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id UUID,
    old_values JSONB,
    new_values JSONB,
    ip_address INET,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);

-- Payroll period uniqueness (ignore cancelled runs)
CREATE UNIQUE INDEX idx_payroll_runs_period ON payroll_runs(period_start, period_end) WHERE status != 'cancelled';

-- Performance indexes
CREATE INDEX idx_employees_user_id ON employees(user_id);
CREATE INDEX idx_attendance_records_date ON attendance_records(attendance_date);
CREATE INDEX idx_leave_requests_employee ON leave_requests(employee_id);
CREATE INDEX idx_leave_requests_status ON leave_requests(status);
CREATE INDEX idx_payroll_items_employee ON payroll_items(employee_id);
CREATE INDEX idx_employee_movements_employee ON employee_movements(employee_id);
CREATE INDEX idx_employee_org_assignments_employee ON employee_org_assignments(employee_id);
CREATE INDEX idx_employee_org_assignments_org ON employee_org_assignments(org_unit_id);
CREATE INDEX idx_employee_shift_assignments_employee ON employee_shift_assignments(employee_id);
CREATE INDEX idx_employee_competencies_employee ON employee_competencies(employee_id);
```

### Timestamp Triggers

All tables with `updated_at` must use a PostgreSQL trigger to auto-update:

```sql
CREATE OR REPLACE FUNCTION update_timestamp() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

Apply to: employees, organizational_units, shift_patterns, competencies, leave_types, employee_leave_balances, leave_requests, attendance_records, attendance_corrections, employee_movements, payroll_runs, payroll_items, employee_competencies, employee_org_assignments, employee_shift_assignments, users.

### API Contract Design

All endpoints follow the pattern: `/api/{module}/{resource}`

**Middleware chain:** `Logger → Recoverer → CORS → [JWT auth] → [role check] → handler`

#### Authentication (existing — add role to response)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/auth/login` | Public | Returns `{access_token, refresh_token, user: {id, email, role}}`; the JWT payload includes the `role` claim |
| POST | `/auth/register` | Public | Admin-only in production (currently open for bootstrap) |
| POST | `/auth/refresh` | Public | Rotates refresh token; returns new tokens with the `role` claim embedded |

#### Master Data — Employees

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| GET | `/api/employees` | JWT | admin,hr | List employees (paginated, filterable) |
| POST | `/api/employees` | JWT | admin,hr | Create employee profile |
| GET | `/api/employees/:id` | JWT | admin,hr,manager(self),employee(self) | Get employee details |
| PUT | `/api/employees/:id` | JWT | admin,hr | Update employee profile |
| DELETE | `/api/employees/:id` | JWT | admin | Deactivate employee |
| GET | `/api/employees/:id/history` | JWT | admin,hr | Employment history |

#### Master Data — Organization

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| GET | `/api/org-units` | JWT | all | List org units (tree structure) |
| POST | `/api/org-units` | JWT | admin | Create org unit |
| PUT | `/api/org-units/:id` | JWT | admin | Update org unit |
| DELETE | `/api/org-units/:id` | JWT | admin | Remove org unit (must be empty) |
| GET | `/api/org-units/:id/members` | JWT | admin,hr,manager | List members of org unit |

#### Master Data — Shifts

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| GET | `/api/shift-patterns` | JWT | all | List shift patterns |
| POST | `/api/shift-patterns` | JWT | admin | Create shift pattern |
| PUT | `/api/shift-patterns/:id` | JWT | admin | Update shift pattern |
| GET | `/api/employees/:id/shift` | JWT | admin,hr,employee(self) | Get employee shift assignment |
| POST | `/api/employees/:id/shift` | JWT | admin,hr | Assign shift to employee |
| GET | `/api/shift-roster` | JWT | admin,hr,manager | Get roster (date range query) |
| POST | `/api/shift-roster` | JWT | admin,hr | Create/update roster entries |

#### Master Data — Competencies

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| GET | `/api/competency-categories` | JWT | all | List categories |
| POST | `/api/competency-categories` | JWT | admin | Create category |
| GET | `/api/competencies` | JWT | all | List competencies (filter by category) |
| POST | `/api/competencies` | JWT | admin | Create competency |
| GET | `/api/employees/:id/competencies` | JWT | admin,hr,manager,employee(self) | Get employee competencies |
| PUT | `/api/employees/:id/competencies` | JWT | admin,hr,manager | Assess/update employee competency |
| GET | `/api/competency-matrix` | JWT | admin,hr | Get competency matrix |

#### Master Data — Leave

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| GET | `/api/leave-types` | JWT | all | List leave types |
| POST | `/api/leave-types` | JWT | admin | Create leave type |
| PUT | `/api/leave-types/:id` | JWT | admin | Update leave type |
| GET | `/api/employees/:id/leave-balance` | JWT | admin,hr,employee(self) | Get leave balance |
| POST | `/api/leave-requests` | JWT | employee,manager,hr,admin | Submit leave request |
| GET | `/api/leave-requests` | JWT | admin,hr,manager(team),employee(self) | List leave requests |
| PUT | `/api/leave-requests/:id/approve` | JWT | manager,admin | Approve leave |
| PUT | `/api/leave-requests/:id/reject` | JWT | manager,admin | Reject leave |
| PUT | `/api/leave-requests/:id/cancel` | JWT | employee(self),admin | Cancel leave |

#### Master Data — User Management

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| GET | `/api/users` | JWT | admin | List users |
| POST | `/api/users` | JWT | admin | Create user account |
| PUT | `/api/users/:id/role` | JWT | admin | Change user role |
| PUT | `/api/users/:id/status` | JWT | admin | Activate/deactivate user |
| POST | `/api/users/:id/reset-password` | JWT | admin | Reset user password |
| GET | `/api/audit-logs` | JWT | admin | View audit logs |
| PUT | `/api/users/me/password` | JWT | any authenticated | Change own password (requires old_password, new_password) |

#### Attendance

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| POST | `/api/attendance/clock-in` | JWT | employee | Clock in |
| POST | `/api/attendance/clock-out` | JWT | employee | Clock out |
| GET | `/api/attendance/my` | JWT | employee | Get own attendance (date range) |
| GET | `/api/attendance/team` | JWT | manager | Get team attendance (date range) |
| GET | `/api/attendance/all` | JWT | admin,hr | Get all attendance (date range, filters) |
| POST | `/api/attendance/corrections` | JWT | employee | Submit correction request |
| GET | `/api/attendance/corrections` | JWT | manager,admin,hr | List correction requests |
| PUT | `/api/attendance/corrections/:id/approve` | JWT | manager,admin | Approve correction |
| PUT | `/api/attendance/corrections/:id/reject` | JWT | manager,admin | Reject correction |
| GET | `/api/holidays` | JWT | all | List company holidays |
| POST | `/api/holidays` | JWT | admin | Create holiday |

#### Payroll

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| POST | `/api/movements` | JWT | hr,manager | Record employee movement |
| GET | `/api/movements` | JWT | hr,admin | List movements (filterable) |
| GET | `/api/employees/:id/movements` | JWT | hr,admin,employee(self) | Employee movement history |
| PUT | `/api/movements/:id/approve` | JWT | admin | Approve salary movement (admin required if salary difference exceeds configured threshold) |
| POST | `/api/payroll/runs` | JWT | hr | Initiate payroll run |
| GET | `/api/payroll/runs` | JWT | hr,admin | List payroll runs |
| GET | `/api/payroll/runs/:id` | JWT | hr,admin | Get payroll run details |
| GET | `/api/payroll/runs/:id/items` | JWT | hr,admin | Get payroll items for run |
| PUT | `/api/payroll/runs/:id/approve` | JWT | admin | Approve payroll run |
| PUT | `/api/payroll/runs/:id/lock` | JWT | admin | Lock payroll run |
| PUT | `/api/payroll/items/:id/override` | JWT | hr,admin | Override payroll item |

#### Reports

| Method | Path | Auth | Role | Description |
|--------|------|------|------|-------------|
| GET | `/api/reports/payslip/:employeeId/:periodId` | JWT | employee(self),hr,admin | Get payslip |
| GET | `/api/reports/payslips/:periodId` | JWT | hr,admin | Generate all payslips for period |
| GET | `/api/reports/payroll-summary` | JWT | hr,admin | Payroll summary (query: period, dept) |
| GET | `/api/reports/payroll-comparison` | JWT | hr,admin | Period-over-period comparison |
| GET | `/api/reports/export/:type` | JWT | hr,admin | Export report (CSV, future: PDF) |

### Self-Access Resolution Pattern

For endpoints marked `(self)`, the handler resolves access by:
1. Look up the employee record by the `:id` path parameter
2. Read the employee's `user_id` from the `employees` table
3. Compare with the JWT `user_id` claim from request context
4. Allow access only if they match (or if the caller has admin/hr role)

### State Machines

#### Payroll Run State Machine
```
draft → processing → pending_approval → approved → locked
  ↑         │              │              │
  └─────────┴──────────────┴──────────────┘ (any state can → cancelled)
```

#### Leave Request State Machine
```
pending → approved → (cancelled if not yet taken)
pending → rejected
```

#### Attendance Correction State Machine
```
pending → approved (attendance record updated)
pending → rejected
```

#### Employee Movement State Machine
```
pending → approved (effective date triggers payroll update)
pending → rejected
```

### Frontend Route Structure

**Note**: Use TanStack Router file-based routing with directory nesting. The routes shown below use dot-notation for readability, but implementation should use directory structure:

```
routes/
  _auth/
    login.tsx
    register.tsx
  _dashboard/
    index.tsx
    employees/
      index.tsx
      $id.tsx
      new.tsx
    organization/
      index.tsx
      units/
        index.tsx
        $id.tsx
    ...
```

```
/                              → Dashboard (role-based home)
/login                         → Login page
/register                      → Admin: create user

/employees                     → Employee list (admin/hr)
/employees/new                 → Create employee
/employees/:id                 → Employee detail (tabs: profile, org, shift, competencies, leave, attendance)
/employees/:id/edit            → Edit employee

/organization                  → Org structure view
/organization/units            → Manage org units
/organization/units/:id        → Org unit detail + members

/shifts                        → Shift patterns list
/shifts/new                    → Create shift pattern
/shifts/:id                    → Edit shift pattern
/roster                        → Shift roster calendar

/competencies                  → Competency categories + competencies
/competency-matrix             → Competency matrix view

/leave/types                   → Leave types management
/leave/balance                 → My leave balance
/leave/requests                → Leave requests (own or team)
/leave/requests/new            → Submit leave request

/attendance                    → My attendance calendar
/attendance/team               → Team attendance (manager)
/attendance/all                → All attendance (admin/hr)
/attendance/corrections        → Correction requests

/payroll                       → Payroll runs list
/payroll/runs/new              → Initiate payroll run
/payroll/runs/:id              → Payroll run detail + items
/payroll/movements             → Employee movements

/reports/payslips              → Payslip generation
/reports/payslip/:employeeId   → Individual payslip
/reports/payroll-summary       → Payroll summary report
/reports/payroll-comparison    → Period comparison

/users                         → User management (admin)
/audit-logs                    → Audit log viewer (admin)
```

### Go Backend Module Structure

```
apps/api/internal/
├── auth/              (existing — add role to claims)
├── config/            (existing)
├── handler/
│   ├── auth.go        (existing — extend login response with role)
│   ├── employee.go    (new)
│   ├── org.go         (new)
│   ├── shift.go       (new)
│   ├── competency.go  (new)
│   ├── leave.go       (new)
│   ├── attendance.go  (new)
│   ├── movement.go    (new)
│   ├── payroll.go     (new)
│   ├── report.go      (new)
│   ├── user.go        (new — admin user management)
│   └── health.go      (existing)
├── middleware/
│   ├── auth.go        (existing — wire to routes)
│   ├── role.go        (new — role-based access check)
│   └── audit.go       (new — audit logging middleware)
├── migrate/
│   └── migrations/    (new SQL files: 003–015)
├── model/
│   ├── user.go        (existing — add Role field)
│   ├── employee.go    (new)
│   ├── org.go         (new)
│   ├── shift.go       (new)
│   ├── competency.go  (new)
│   ├── leave.go       (new)
│   ├── attendance.go  (new)
│   ├── movement.go    (new)
│   ├── payroll.go     (new)
│   └── report.go      (new)
├── repository/
│   ├── user.go        (existing — add role queries)
│   ├── refresh_token.go (existing)
│   ├── employee.go    (new)
│   ├── org.go         (new)
│   ├── shift.go       (new)
│   ├── competency.go  (new)
│   ├── leave.go       (new)
│   ├── attendance.go  (new)
│   ├── movement.go    (new)
│   ├── payroll.go     (new)
│   └── audit.go       (new)
└── server/
    └── server.go      (existing — wire all new routes)
```

### Frontend Module Structure

```
apps/web/src/
├── routes/
│   ├── __root.tsx              (existing — add auth context, sidebar nav)
│   ├── _auth.tsx               (new — auth layout wrapper)
│   ├── _auth.login.tsx         (new)
│   ├── _dashboard.tsx          (new — dashboard layout with sidebar)
│   ├── _dashboard.index.tsx    (new — role-based home)
│   ├── _dashboard.employees.tsx           (new — list)
│   ├── _dashboard.employees.$id.tsx       (new — detail)
│   ├── _dashboard.organization.tsx        (new)
│   ├── _dashboard.shifts.tsx              (new)
│   ├── _dashboard.roster.tsx              (new)
│   ├── _dashboard.competencies.tsx        (new)
│   ├── _dashboard.leave.tsx               (new)
│   ├── _dashboard.attendance.tsx          (new)
│   ├── _dashboard.payroll.tsx             (new)
│   ├── _dashboard.reports.tsx             (new)
│   ├── _dashboard.users.tsx               (new — admin)
│   └── _dashboard.audit-logs.tsx          (new — admin)
├── components/
│   ├── header.tsx              (existing — update with role-based nav)
│   ├── loader.tsx              (existing)
│   ├── sidebar.tsx             (new — main navigation)
│   ├── auth-guard.tsx          (new — route protection)
│   ├── data-table.tsx          (new — reusable table with sorting/filtering/pagination)
│   ├── date-range-picker.tsx   (new — date range selection)
│   ├── search-input.tsx        (new — debounced search)
│   ├── confirm-dialog.tsx      (new — confirmation modal)
│   └── status-badge.tsx        (new — colored status indicator)
├── lib/
│   ├── api.ts                  (new — typed API client using fetch)
│   ├── auth.ts                 (new — auth context, token management)
│   └── utils.ts                (existing)
└── hooks/
    ├── use-auth.ts             (new — auth hook)
    ├── use-employees.ts        (new — TanStack Query hooks)
    ├── use-attendance.ts       (new)
    ├── use-leave.ts            (new)
    ├── use-payroll.ts          (new)
    └── use-debounce.ts         (new)
```

---

## Testing Decisions

### Testing Strategy

**Backend (Go):**
- **Repository layer**: Integration tests against a real PostgreSQL test database (Docker). Each repository method gets a test that creates, reads, updates, and verifies SQL behavior.
- **Handler layer**: HTTP handler tests using `httptest` with mocked repositories. Test request decoding, validation, auth middleware, role checks, and response formatting.
- **No Go unit tests for business logic** — the business logic is thin (SQL queries + validation), so integration tests at the repository level provide the highest signal.

**Frontend (React):**
- **Component tests**: `@testing-library/react` for interactive components (forms, buttons, modals). Focus on user-visible behavior: renders correctly, handles clicks, shows errors.
- **Route tests**: Verify route protection (redirects unauthenticated users, blocks wrong roles).
- **No snapshot tests** — they're fragile and low-value.

### High-Level Testing Seams

1. **Auth middleware → role enforcement**: Test that endpoints return 401 without token and 403 with wrong role.
2. **Repository → database**: Test SQL queries against real Postgres with seeded data.
3. **Handler → HTTP contract**: Test request/response JSON shapes, status codes, error messages.
4. **Frontend → API integration**: Mock API responses, verify component rendering and user interactions.
5. **State machine transitions**: Test payroll/leave/correction state transitions reject invalid moves.

### Key Test Scenarios

| Module | Scenario | Expected |
|--------|----------|----------|
| Auth | Login with valid credentials | 200 + tokens |
| Auth | Login with invalid password | 401 |
| Auth | Access protected route without token | 401 |
| Auth | Employee accesses admin endpoint | 403 |
| Employee | Create employee with duplicate email | 409 |
| Employee | Create employee with missing required fields | 400 |
| Leave | Request leave with insufficient balance | 400 |
| Leave | Approve leave deducts balance | 200 + balance updated |
| Leave | Cancel approved leave restores balance | 200 + balance restored |
| Attendance | Double clock-in same day | 409 or update |
| Attendance | Auto-close missing clock-out | Record closed at shift end |
| Payroll | Process payroll with missing attendance | Warning + proceed |
| Payroll | Approve payroll then try to modify | 409 locked |
| Payroll | Lock payroll run | Cannot be modified |

---

## Out of Scope

1. **Mobile applications** — Web-only for this phase. No React Native, Flutter, or PWA.
2. **Real-time notifications** — No WebSocket/SSE push notifications. Polling-based refresh acceptable.
3. **Offline attendance** — No service worker or offline queue. Requires network connection.
4. **Biometric/facial recognition** — No biometric clock-in. Web-based clock-in only.
5. **GPS/location tracking** — No geofencing or location capture for attendance.
6. **PDF generation** — Payslips displayed as HTML. PDF export is a future enhancement.
7. **Email/SMS notifications** — No email or SMS integration. In-app notifications only.
8. **Multi-company/tenant** — Single-tenant only. No company switching or data isolation.
9. **Salary bank file generation** — No bank transfer file (CSV/XML) export for salary payments.
10. **Tax calculation engine** — No automated tax calculation. Tax amounts entered manually or via simple rules.
11. **Workflow engine** — No configurable approval workflows. Hardcoded approve/reject flows.
12. **Document management** — No file upload/attachment for employee documents (contracts, certificates).
13. **Performance review module** — Competency tracking only. No 360° reviews or goal setting.
14. **Recruitment/onboarding workflow** — Employee creation only. No job posting, applicant tracking, or onboarding checklists.
15. **Expense management** — Not included.
16. **Training/LMS integration** — Competency assessment only. No learning management.
17. **SSO/OAuth** — JWT only. No SAML, OAuth2, or LDAP integration.
18. **API rate limiting** — Not implemented in this phase.
19. **Internationalization (i18n)** — English only. No multi-language support.
20. **Dark mode toggle** — Currently hardcoded dark. No theme switching.

---

## Further Notes

### Security Considerations

- **Password hashing**: bcrypt cost 10 (existing, adequate).
- **JWT secrets**: Must be rotated in production. Currently hardcoded default in config.
- **RBAC enforcement**: Must be enforced at the API middleware level, not just frontend. Frontend hides UI, backend enforces access.
- **SQL injection**: pgx parameterized queries prevent injection. No string concatenation in SQL.
- **CORS**: Currently allow-all (`*`). Must be restricted to production domain.
- **Audit logging**: All state-changing operations (create, update, delete, approve, reject) must write to `audit_logs` table.
- **Sensitive data**: Employee PII (phone, address, emergency contact) must be accessible only to authorized roles.
- **Salary movement threshold**: Admin approval required when salary adjustment exceeds configurable threshold (default: 20% increase or decrease). Threshold stored in config, not hardcoded.

### Performance Requirements

- **API response time**: <200ms for list endpoints (paginated), <100ms for single-entity lookups.
- **Concurrent users**: Support 50 simultaneous users (SME scale).
- **Database**: PostgreSQL connection pool sized for expected load (pgxpool default is fine initially).
- **Frontend**: Code-split by route (TanStack Router handles this). Lazy-load dashboard sections.

### Data Integrity

- **Foreign keys**: All relationships enforced at database level with `ON DELETE RESTRICT` or `CASCADE` as appropriate.
- **Soft deletes**: Employee deactivation is status change, not row deletion. All historical data preserved.
- **Idempotency**: Payroll run initiation must be idempotent for a given period (no duplicate runs).
- **Concurrency**: Use `SELECT ... FOR UPDATE` where race conditions exist (e.g., leave balance deduction, payroll processing).

### Migration Strategy

- All schema changes via numbered SQL migration files in `apps/api/internal/migrate/migrations/`.
- Migrations run automatically on API startup (existing pattern).
- `down` migrations required for rollback capability.
- Data migrations (e.g., seeding default leave types, org units) handled in separate migration files.

### Future Extension Points

- **Plugin system**: Repository pattern makes it easy to swap SQL implementations.
- **API versioning**: URL prefix `/api/v1/` ready for versioning when breaking changes occur.
- **Webhook support**: Audit log table structure supports future webhook integration.
- **Report engine**: Report handlers designed as thin query + format layers — pluggable export formats.
- **Multi-currency**: Payroll amounts are `DECIMAL(15,2)` — currency field can be added to payroll_items in future.
- **Approval workflows**: Current hardcoded approve/reject can be extracted to a workflow engine when complexity demands it.
