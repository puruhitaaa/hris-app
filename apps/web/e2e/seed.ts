import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export const TEST_PASSWORD = "Test1234!";
export const DEFAULT_API_URL = "http://localhost:8080";

export const TEST_USERS = {
  admin: { email: "admin@hris.test", password: TEST_PASSWORD },
  hr: { email: "hr@hris.test", password: TEST_PASSWORD },
  manager: { email: "manager@hris.test", password: TEST_PASSWORD },
  employee: { email: "employee@hris.test", password: TEST_PASSWORD },
} as const;

export const SEED_LEAVE_BALANCES = { annual: 20, sick: 10 } as const;

type Role = keyof typeof TEST_USERS;

export type SeedUser = {
  token: string;
  userId: string;
  employeeId: string;
};

export type SeedData = {
  admin: SeedUser;
  hr: SeedUser;
  manager: SeedUser;
  employee: SeedUser;
  orgUnitId: string;
  shiftPatternId: string;
  leaveTypeIds: { annual: string; sick: string };
  holidayId: string;
};

export type AuthResponse = {
  access_token: string;
  refresh_token: string;
  user: { id: string; email: string; role: string };
};

type UserResponse = { id: string; email: string; role: string };
type EmployeeResponse = { id: string; email: string; employee_number: string; status: string };
type OrgUnitResponse = { id: string; name: string; code?: string };
type ShiftPatternResponse = { id: string; name: string };
type LeaveTypeResponse = { id: string; name: string; code: string };
type HolidayResponse = { id: string; name: string; holiday_date: string };
type PayrollPeriod = { start: string; end: string };
type PayrollRunPeriod = { period_end: string };
type APIRequestContextLike = {
  get(url: string, options?: { headers?: Record<string, string> }): Promise<{
    status(): number;
    json(): Promise<unknown>;
  }>;
};

let payrollPeriodNextStart = Number.NEGATIVE_INFINITY;

export async function allocatePayrollPeriod(
  requester: APIRequestContextLike,
  apiURL: string,
  token: string,
): Promise<PayrollPeriod> {
  const response = await requester.get(`${apiURL}/api/payroll/runs`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status() !== 200) throw new Error(`GET /api/payroll/runs returned ${response.status()}`);
  const runs = (await response.json()) as PayrollRunPeriod[];
  const maxEnd = runs.reduce((latest, run) => {
    const end = Date.parse(run.period_end);
    return Number.isNaN(end) ? latest : Math.max(latest, end);
  }, Number.NEGATIVE_INFINITY);
  const day = 24 * 60 * 60 * 1_000;
  const futureBase = Date.now() + 365 * day;
  const startTime = Math.max(Number.isFinite(maxEnd) ? maxEnd + day : futureBase, futureBase, payrollPeriodNextStart);
  payrollPeriodNextStart = startTime + 28 * day;
  const start = new Date(startTime);
  const end = new Date(startTime + 27 * day);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export async function getSeedData(): Promise<SeedData> {
  return JSON.parse(await readFile(resolve(process.cwd(), "e2e/.auth/seed-data.json"), "utf8")) as SeedData;
}

async function requestJson<T>(
  apiURL: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiURL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch (error) {
    throw new Error(
      `Request ${init.method ?? "GET"} ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "error" in body
        ? String(body.error)
        : typeof body === "string" && body
          ? body
          : response.statusText;
    throw new Error(`${init.method ?? "GET"} ${path} returned ${response.status}: ${detail}`);
  }
  return body as T;
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

async function login(apiURL: string, role: Role): Promise<AuthResponse> {
  return requestJson<AuthResponse>(apiURL, "/auth/login", {
    method: "POST",
    body: JSON.stringify(TEST_USERS[role]),
  });
}

async function registerOrFind(apiURL: string, role: Role): Promise<UserResponse> {
  try {
    const response = await requestJson<AuthResponse>(apiURL, "/auth/register", {
      method: "POST",
      body: JSON.stringify(TEST_USERS[role]),
    });
    return response.user;
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("returned 400")) throw error;
    const response = await login(apiURL, role);
    return response.user;
  }
}

async function createOrFind<T extends { id: string }>(
  create: () => Promise<T>,
  find: () => Promise<T | undefined>,
  description: string,
): Promise<T> {
  try {
    return await create();
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("returned 400")) throw error;
    const existing = await find();
    if (!existing) throw new Error(`Could not find existing ${description}: ${error.message}`);
    return existing;
  }
}

function findOrgUnit(units: OrgUnitResponse[], name: string, code: string): OrgUnitResponse | undefined {
  for (const unit of units) {
    if (unit.name === name || unit.code === code) return unit;
  }
  return undefined;
}

function dateInDays(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export async function seedTestData(API_URL = DEFAULT_API_URL): Promise<SeedData> {
  console.log(`[e2e] Seeding test data through ${API_URL}`);

  const users = {} as Record<Role, UserResponse>;
  for (const role of Object.keys(TEST_USERS) as Role[]) {
    users[role] = await registerOrFind(API_URL, role);
    console.log(`[e2e] User ready: ${TEST_USERS[role].email}`);
  }

  let initialAdmin: AuthResponse;
  try {
    initialAdmin = await requestJson<AuthResponse>(API_URL, "/auth/bootstrap", {
      method: "POST",
      body: JSON.stringify(TEST_USERS.admin),
    });
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("returned 403: admin already exists")) throw error;
    initialAdmin = await login(API_URL, "admin");
  }
  for (const role of Object.keys(TEST_USERS) as Role[]) {
    await requestJson<UserResponse>(API_URL, `/api/users/${users[role].id}/role`, {
      method: "PUT",
      headers: authHeaders(initialAdmin.access_token),
      body: JSON.stringify({ role }),
    });
    console.log(`[e2e] Role ready: ${role}`);
  }

  const auth = {} as Record<Role, AuthResponse>;
  for (const role of Object.keys(TEST_USERS) as Role[]) auth[role] = await login(API_URL, role);

  const employeeDetails = {
    admin: { first_name: "Admin", last_name: "User", email: TEST_USERS.admin.email, hire_date: "2024-01-15", employee_number: "EMP001" },
    hr: { first_name: "HR", last_name: "Staff", email: TEST_USERS.hr.email, hire_date: "2024-02-01", employee_number: "EMP002" },
    manager: { first_name: "Manager", last_name: "Person", email: TEST_USERS.manager.email, hire_date: "2024-01-20", employee_number: "EMP003" },
    employee: { first_name: "Employee", last_name: "Worker", email: TEST_USERS.employee.email, hire_date: "2024-03-01", employee_number: "EMP004" },
  } as const;
  const employees = {} as Record<Role, EmployeeResponse>;
  for (const role of Object.keys(employeeDetails) as Role[]) {
    const email = TEST_USERS[role].email;
    const num = employeeDetails[role].employee_number;
    employees[role] = await createOrFind(
      () => requestJson<EmployeeResponse>(API_URL, "/api/employees", { method: "POST", headers: authHeaders(auth.admin.access_token), body: JSON.stringify(employeeDetails[role]) }),
      async () => {
        const results = await requestJson<EmployeeResponse[]>(API_URL, `/api/employees?search=${encodeURIComponent(email)}`, { headers: authHeaders(auth.admin.access_token) });
        return results.find((employee) => employee.email === email || employee.employee_number === num);
      },
      `employee ${email}`,
    );
    console.log(`[e2e] Employee profile ready: ${TEST_USERS[role].email}`);
  }

  const orgUnit = await createOrFind(
    () => requestJson<OrgUnitResponse>(API_URL, "/api/org-units", { method: "POST", headers: authHeaders(auth.admin.access_token), body: JSON.stringify({ name: "Engineering", code: "ENG" }) }),
    async () => findOrgUnit(await requestJson<OrgUnitResponse[]>(API_URL, "/api/org-units", { headers: authHeaders(auth.admin.access_token) }), "Engineering", "ENG"),
    "Engineering org unit",
  );
  const currentMembers = await requestJson<EmployeeResponse[]>(API_URL, `/api/org-units/${orgUnit.id}/members`, {
    headers: authHeaders(auth.admin.access_token),
  });
  for (const role of Object.keys(employees) as Role[]) {
    if (currentMembers.some(({ id }) => id === employees[role].id)) continue;
    await requestJson(API_URL, `/api/org-units/${orgUnit.id}/assignments`, {
      method: "POST",
      headers: authHeaders(auth.admin.access_token),
      body: JSON.stringify({ employee_id: employees[role].id, position: "Engineer", effective_date: "2024-01-01" }),
    });
  }

  const patterns = await requestJson<ShiftPatternResponse[]>(API_URL, "/api/shift-patterns", { headers: authHeaders(auth.admin.access_token) });
  const shiftPattern = await createOrFind(
    () => requestJson<ShiftPatternResponse>(API_URL, "/api/shift-patterns", { method: "POST", headers: authHeaders(auth.admin.access_token), body: JSON.stringify({ name: "Morning", start_time: "06:00", end_time: "14:00", is_active: true }) }),
    async () => patterns.find(({ name }) => name === "Morning"),
    "Morning shift pattern",
  );

  const leavePayloads = {
    annual: { name: "Annual Leave", code: "AL", accrual_rate: 1.25, max_balance: 15, carryover_allowed: true, max_carryover: 5, is_active: true },
    sick: { name: "Sick Leave", code: "SL", accrual_rate: 1, max_balance: 10, carryover_allowed: false, max_carryover: 0, is_active: true },
  } as const;
  const leaveTypes = await requestJson<LeaveTypeResponse[]>(API_URL, "/api/leave-types", { headers: authHeaders(auth.admin.access_token) });
  const leaveTypeIds = {} as { annual: string; sick: string };
  for (const key of Object.keys(leavePayloads) as (keyof typeof leavePayloads)[]) {
    const leaveType = await createOrFind(
      () => requestJson<LeaveTypeResponse>(API_URL, "/api/leave-types", { method: "POST", headers: authHeaders(auth.admin.access_token), body: JSON.stringify(leavePayloads[key]) }),
      async () => leaveTypes.find(({ code }) => code === leavePayloads[key].code),
      `${leavePayloads[key].name} leave type`,
    );
    leaveTypeIds[key] = leaveType.id;
  }

  const currentYear = new Date().getFullYear();
  for (const role of Object.keys(employees) as Role[]) {
    for (const key of Object.keys(leaveTypeIds) as (keyof typeof leaveTypeIds)[]) {
      await requestJson<void>(API_URL, `/api/employees/${employees[role].id}/leave-balance`, {
        method: "POST",
        headers: authHeaders(auth.admin.access_token),
        body: JSON.stringify({ leave_type_id: leaveTypeIds[key], year: currentYear, balance: SEED_LEAVE_BALANCES[key] }),
      });
    }
  }

  const holidays = await requestJson<HolidayResponse[]>(API_URL, "/api/holidays", { headers: authHeaders(auth.admin.access_token) });
  const newYearDate = dateInDays(60);
  const holiday = await createOrFind(
    () => requestJson<HolidayResponse>(API_URL, "/api/holidays", { method: "POST", headers: authHeaders(auth.admin.access_token), body: JSON.stringify({ name: "New Year", holiday_date: newYearDate, is_recurring: true }) }),
    async () => holidays.find(({ name, holiday_date }) => name === "New Year" && holiday_date === newYearDate),
    "New Year holiday",
  );

  const result: SeedData = {
    admin: { token: auth.admin.access_token, userId: users.admin.id, employeeId: employees.admin.id },
    hr: { token: auth.hr.access_token, userId: users.hr.id, employeeId: employees.hr.id },
    manager: { token: auth.manager.access_token, userId: users.manager.id, employeeId: employees.manager.id },
    employee: { token: auth.employee.access_token, userId: users.employee.id, employeeId: employees.employee.id },
    orgUnitId: orgUnit.id,
    shiftPatternId: shiftPattern.id,
    leaveTypeIds,
    holidayId: holiday.id,
  };
  console.log("[e2e] Test data seed complete");
  return result;
}
