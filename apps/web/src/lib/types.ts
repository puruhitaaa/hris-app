// Shared API entity types for Master Data module.
// Field names use snake_case to match API payloads.

export interface Employee {
  id: string;
  user_id?: string | null;
  employee_number: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  hire_date: string;
  status: "active" | "inactive" | "terminated" | string;
  department?: string | null;
  org_unit_id?: string | null;
  position?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface EmployeePayload {
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  date_of_birth?: string;
  gender?: string;
  address?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  hire_date: string;
  employee_number?: string;
}

export interface OrgUnit {
  id: string;
  name: string;
  code?: string | null;
  parent_id?: string | null;
  manager_id?: string | null;
  manager_name?: string | null;
  headcount?: number;
  children?: OrgUnit[];
}

export interface OrgUnitPayload {
  name: string;
  code?: string;
  parent_id?: string | null;
  manager_id?: string | null;
}

export interface ShiftPattern {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  is_active: boolean;
}

export interface ShiftPatternPayload {
  name: string;
  start_time: string;
  end_time: string;
  is_active: boolean;
}

export interface RosterEntry {
  id: string;
  employee_id: string;
  employee_name?: string;
  employee_number?: string;
  shift_pattern_id: string;
  shift_pattern_name?: string;
  date: string;
}

export interface RosterEntryPayload {
  employee_id: string;
  shift_pattern_id: string;
  date: string;
}

export interface CompetencyCategory {
  id: string;
  name: string;
  description?: string | null;
}

export interface Competency {
  id: string;
  category_id: string;
  name: string;
  description?: string | null;
}

export interface CompetencyMatrixRow {
  employee_id: string;
  employee_name: string;
  employee_number?: string;
  department?: string | null;
  competencies: {
    competency_id: string;
    competency_name: string;
    category_id?: string;
    level: number | null;
  }[];
}

export interface LeaveType {
  id: string;
  name: string;
  code: string;
  accrual_rate: number;
  max_balance: number;
  carryover_allowed: boolean;
  max_carryover: number;
  is_active: boolean;
}

export interface LeaveBalance {
  leave_type_id: string;
  leave_type_name: string;
  leave_type_code?: string;
  balance: number;
  accrued?: number;
  used?: number;
  carried_over?: number;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  employee_name?: string;
  employee_number?: string;
  leave_type_id: string;
  leave_type_name?: string;
  start_date: string;
  end_date: string;
  reason?: string | null;
  status: "pending" | "approved" | "rejected" | string;
  created_at?: string;
}

export interface LeaveRequestPayload {
  leave_type_id: string;
  start_date: string;
  end_date: string;
  reason?: string;
}

export interface AppUser {
  id: string;
  name?: string;
  email: string;
  role: "admin" | "hr" | "manager" | "employee";
  is_active: boolean;
}

export interface AuditLog {
  id: string;
  user_id?: string | null;
  user_email?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  old_values?: Record<string, unknown> | null;
  new_values?: Record<string, unknown> | null;
  created_at: string;
}

// ─── Attendance ────────────────────────────────────────────────────────────

export interface AttendanceRecord {
  id: string;
  employee_id: string;
  employee_name?: string;
  employee_number?: string;
  attendance_date: string;
  clock_in: string | null;
  clock_out: string | null;
  status:
    | "present"
    | "absent"
    | "late"
    | "early_departure"
    | "leave"
    | "holiday"
    | "weekend";
  hours_worked: number | null;
  overtime_hours: number;
  notes: string | null;
}

export interface AttendanceCorrection {
  id: string;
  attendance_record_id: string;
  requested_by: string;
  employee_name?: string;
  original_clock_in: string | null;
  original_clock_out: string | null;
  requested_clock_in: string | null;
  requested_clock_out: string | null;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_comment: string | null;
}

export interface Holiday {
  id: string;
  name: string;
  holiday_date: string;
  is_recurring: boolean;
}

// ─── Payroll ───────────────────────────────────────────────────────────────

export interface EmployeeMovement {
  id: string;
  employee_id: string;
  employee_name?: string;
  movement_type:
    | "promotion"
    | "demotion"
    | "transfer"
    | "salary_adjustment"
    | "hire"
    | "termination";
  effective_date: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown>;
  reason: string | null;
  requested_by: string | null;
  approved_by: string | null;
  status: "pending" | "approved" | "rejected";
}

export interface PayrollRun {
  id: string;
  period_start: string;
  period_end: string;
  status:
    | "draft"
    | "processing"
    | "pending_approval"
    | "approved"
    | "locked"
    | "cancelled";
  total_employees: number;
  total_gross: number;
  total_deductions: number;
  total_net: number;
  processed_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  locked_at: string | null;
}

export interface PayrollItem {
  id: string;
  payroll_run_id: string;
  employee_id: string;
  employee_name?: string;
  employee_number?: string;
  base_salary: number;
  overtime_pay: number;
  shift_allowance: number;
  bonus: number;
  other_earnings: number;
  gross_pay: number;
  tax_deduction: number;
  social_security: number;
  other_deductions: number;
  total_deductions: number;
  net_pay: number;
  notes: string | null;
}

// ─── Reports ───────────────────────────────────────────────────────────────

export interface Payslip {
  employee: {
    id: string;
    name: string;
    employee_number: string;
    department: string;
  };
  period: {
    start: string;
    end: string;
  };
  earnings: {
    base_salary: number;
    overtime_pay: number;
    shift_allowance: number;
    bonus: number;
    other_earnings: number;
    total: number;
  };
  deductions: {
    tax: number;
    social_security: number;
    other_deductions: number;
    total: number;
  };
  net_pay: number;
}

export interface PayslipListItem {
  employee_id: string;
  employee_name: string;
  employee_number: string;
  department?: string | null;
  net_pay: number;
  status: string;
}

export interface PayrollSummaryRow {
  department: string;
  headcount: number;
  total_gross: number;
  total_deductions: number;
  total_net: number;
  average: number;
}

export interface PayrollComparison {
  period1: {
    start: string;
    end: string;
    total_gross: number;
    total_deductions: number;
    total_net: number;
    headcount: number;
  };
  period2: {
    start: string;
    end: string;
    total_gross: number;
    total_deductions: number;
    total_net: number;
    headcount: number;
  };
  deltas: {
    gross: { amount: number; percentage: number };
    deductions: { amount: number; percentage: number };
    net: { amount: number; percentage: number };
    headcount: { amount: number; percentage: number };
  };
}
