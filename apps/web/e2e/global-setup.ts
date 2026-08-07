import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  seedTestData,
  DEFAULT_API_URL,
  SEED_LEAVE_BALANCES,
  TEST_PASSWORD,
  TEST_USERS,
  type AuthResponse,
  type SeedData,
} from "./seed";

const API_URL = DEFAULT_API_URL;
const WEB_URL = "http://localhost:3001";
const AUTH_DIR = resolve(process.cwd(), "e2e/.auth");
// CI sets ACCESS_TOKEN_EXPIRY to 24h so serial E2E tests do not outlive their auth state.

async function login(email: string): Promise<AuthResponse> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: TEST_PASSWORD }),
  });
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(`POST /auth/login for ${email} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body as AuthResponse;
}

async function waitForApi(): Promise<void> {
  for (let attempt = 1; attempt <= 10; attempt++) {
    try {
      const response = await fetch(`${API_URL}/health`);
      if (response.ok) return;
    } catch {
      // The API may still be starting.
    }
    if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error(`API server not ready at ${API_URL} — ensure docker-compose up or go run . is running`);
}

type Employee = { id: string; status: string };
type LeaveBalance = { leave_type_id: string; balance: number; used: number };
type AppUser = { id: string; email: string; role: string; is_active: boolean };
type Holiday = { id: string; name: string; holiday_date: string };

async function cleanupEmployees(seedData: SeedData): Promise<void> {
  const employees: Employee[] = [];
  for (let page = 1; ; page += 1) {
    const response = await fetch(`${API_URL}/api/employees?page=${page}&limit=100`, {
      headers: { Authorization: `Bearer ${seedData.admin.token}` },
    });
    const batch = (await response.json()) as Employee[];
    if (!response.ok) throw new Error(`GET /api/employees returned ${response.status}`);
    employees.push(...batch);
    if (batch.length < 100) break;
  }

  const seededIds = new Set([
    seedData.admin.employeeId,
    seedData.hr.employeeId,
    seedData.manager.employeeId,
    seedData.employee.employeeId,
  ]);
  for (const employee of employees) {
    if (employee.status !== "active" || seededIds.has(employee.id)) continue;
    const deactivated = await fetch(`${API_URL}/api/employees/${employee.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${seedData.admin.token}` },
    });
    if (!deactivated.ok && deactivated.status !== 404) {
      throw new Error(`DELETE /api/employees/${employee.id} returned ${deactivated.status}`);
    }
  }
}

async function ensureSeedLeaveBalances(seedData: SeedData): Promise<void> {
  const employees = [seedData.admin, seedData.hr, seedData.manager, seedData.employee];
  const leaveTypes = [
    ["annual", seedData.leaveTypeIds.annual],
    ["sick", seedData.leaveTypeIds.sick],
  ] as const;
  const currentYear = new Date().getUTCFullYear();

  for (const employee of employees) {
    for (const year of [currentYear, currentYear + 1]) {
      const response = await fetch(`${API_URL}/api/employees/${employee.employeeId}/leave-balance?year=${year}`, {
        headers: { Authorization: `Bearer ${seedData.admin.token}` },
      });
      const body = (await response.json()) as unknown;
      const balances = Array.isArray(body) ? (body as LeaveBalance[]) : [];
      if (!response.ok) throw new Error(`GET leave balance for ${employee.employeeId} returned ${response.status}`);
      for (const [key, leaveTypeId] of leaveTypes) {
        const balance = balances.find((entry) => entry.leave_type_id === leaveTypeId);
        if (balance?.balance === SEED_LEAVE_BALANCES[key] && balance.used === 0) continue;
        const updated = await fetch(`${API_URL}/api/employees/${employee.employeeId}/leave-balance?year=${year}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${seedData.admin.token}` },
          body: JSON.stringify({ leave_type_id: leaveTypeId, year, balance: SEED_LEAVE_BALANCES[key] }),
        });
        if (!updated.ok) throw new Error(`POST leave balance for ${employee.employeeId} returned ${updated.status}`);
      }
    }
  }
}

async function cleanupStaleUsers(seedData: SeedData): Promise<void> {
  const response = await fetch(`${API_URL}/api/users`, {
    headers: { Authorization: `Bearer ${seedData.admin.token}` },
  });
  const users = (await response.json()) as AppUser[];
  if (!response.ok) throw new Error(`GET /api/users returned ${response.status}`);

  const seedEmails = new Set<string>(Object.values(TEST_USERS).map((u) => u.email));
  for (const user of users) {
    if (seedEmails.has(user.email as (typeof TEST_USERS)[keyof typeof TEST_USERS]["email"])) continue;
    if (!user.is_active) continue;
    const deactivated = await fetch(`${API_URL}/api/users/${user.id}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${seedData.admin.token}` },
      body: JSON.stringify({ is_active: false }),
    });
    if (!deactivated.ok) {
      console.warn(`[e2e] Could not deactivate stale user ${user.email}`);
    }
  }
}

async function cleanupStaleHolidays(seedData: SeedData): Promise<void> {
  const response = await fetch(`${API_URL}/api/holidays`, {
    headers: { Authorization: `Bearer ${seedData.admin.token}` },
  });
  const holidays = (await response.json()) as Holiday[];
  if (!response.ok) throw new Error(`GET /api/holidays returned ${response.status}`);

  for (const holiday of holidays) {
    if (holiday.id === seedData.holidayId) continue;
    const deleted = await fetch(`${API_URL}/api/holidays/${holiday.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${seedData.admin.token}` },
    });
    if (!deleted.ok && deleted.status !== 404) {
      console.warn(`[e2e] Could not delete stale holiday ${holiday.name}`);
    }
  }
}

export default async function globalSetup(): Promise<void> {
  console.log("[e2e] Running global setup");
  await mkdir(AUTH_DIR, { recursive: true });
  await waitForApi();
  const seedData = await seedTestData(API_URL);
  await cleanupEmployees(seedData);
  await cleanupStaleUsers(seedData);
  await cleanupStaleHolidays(seedData);
  await ensureSeedLeaveBalances(seedData);
  await writeFile(resolve(AUTH_DIR, "seed-data.json"), JSON.stringify(seedData, null, 2));

  for (const role of Object.keys(TEST_USERS) as (keyof typeof TEST_USERS)[]) {
    const auth = await login(TEST_USERS[role].email);
    await writeFile(
      resolve(AUTH_DIR, `${role}.json`),
      JSON.stringify({
        cookies: [],
        origins: [{
          origin: WEB_URL,
          localStorage: [
            { name: "hris_access_token", value: auth.access_token },
            { name: "hris_refresh_token", value: auth.refresh_token },
            { name: "hris_user", value: JSON.stringify(auth.user) },
          ],
        }],
      }, null, 2),
    );
    console.log(`[e2e] Auth state saved: ${role}`);
  }
  console.log("[e2e] Global setup complete");
}
