import type { APIRequestContext } from "@playwright/test";
import { test, expect } from "../fixtures";
import { getSeedData, TEST_USERS, TEST_PASSWORD, DEFAULT_API_URL } from "../seed";

type JsonObject = Record<string, unknown>;

type Movement = {
  id: string;
  employee_id: string;
  movement_type: string;
  effective_date: string;
  old_value?: JsonObject;
  new_value?: JsonObject;
  status: string;
  approved_by?: string;
};

type PayrollRun = {
  id: string;
  period_start: string;
  period_end: string;
  status: string;
  total_employees: number;
  total_gross: number;
  total_deductions: number;
  total_net: number;
};

type PayrollItem = {
  id: string;
  payroll_run_id: string;
  employee_id: string;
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
  notes?: string;
};

type Payslip = {
  employee: { id: string; name: string };
  period: { start: string; end: string };
  earnings: { base_salary: number; overtime_pay: number; total: number };
  deductions: { total: number };
  net_pay: number;
};

type SummaryRow = {
  department: string;
  headcount: number;
  total_gross: number;
  total_deductions: number;
  total_net: number;
  average: number;
};

type Period = { start: string; end: string };

let periodSequence = 0;

function auth(token: string) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

function jsonAuth(token: string, data: JsonObject) {
  return { ...auth(token), data };
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext["get"]>>, status: number): Promise<T> {
  expect(response.status()).toBe(status);
  return (await response.json()) as T;
}

function uniquePeriod(): Period {
  // Keep periods deterministic in shape while avoiding the unique-period database index.
  const dayOffset = (Date.now() + periodSequence++) % 9000;
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 27));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

async function recordMovement(
  request: APIRequestContext,
  apiURL: string,
  token: string,
  employeeId: string,
  movementType: string,
  newValue: JsonObject,
  reason: string,
): Promise<Movement> {
  const response = await request.post(
    `${apiURL}/api/movements`,
    jsonAuth(token, {
      employee_id: employeeId,
      movement_type: movementType,
      effective_date: "2026-01-01",
      old_value: { base_salary: 0 },
      new_value: newValue,
      reason,
    }),
  );
  return json<Movement>(response, 201);
}

async function approveMovement(
  request: APIRequestContext,
  apiURL: string,
  token: string,
  movementId: string,
): Promise<Movement> {
  const response = await request.put(`${apiURL}/api/movements/${movementId}/approve`, auth(token));
  return json<Movement>(response, 200);
}

async function seedPayrollSalaries(
  request: APIRequestContext,
  apiURL: string,
  hrToken: string,
  adminToken: string,
  seedData: Awaited<ReturnType<typeof getSeedData>>,
): Promise<void> {
  const employees = [seedData.admin, seedData.hr, seedData.manager, seedData.employee];
  for (const [index, employee] of employees.entries()) {
    const movement = await recordMovement(
      request,
      apiURL,
      hrToken,
      employee.employeeId,
      "salary_adjustment",
      { base_salary: 5000 + index * 500 },
      "Payroll E2E salary fixture",
    );
    await approveMovement(request, apiURL, adminToken, movement.id);
  }
}

async function createRun(
  request: APIRequestContext,
  apiURL: string,
  hrToken: string,
  period: Period,
): Promise<PayrollRun> {
  const response = await request.post(
    `${apiURL}/api/payroll/runs`,
    jsonAuth(hrToken, { period_start: period.start, period_end: period.end }),
  );
  return json<PayrollRun>(response, 201);
}

async function createProcessedRun(
  request: APIRequestContext,
  apiURL: string,
  hrToken: string,
  adminToken: string,
  seedData: Awaited<ReturnType<typeof getSeedData>>,
): Promise<PayrollRun> {
  await seedPayrollSalaries(request, apiURL, hrToken, adminToken, seedData);
  const run = await createRun(request, apiURL, hrToken, uniquePeriod());

  // The API currently processes a newly-created run synchronously. Preserve the
  // draft -> processing -> pending_approval assertion when that endpoint is split.
  if (run.status === "draft") {
    const response = await request.put(`${apiURL}/api/payroll/runs/${run.id}/process`, auth(hrToken));
    await json<PayrollRun>(response, 200);
  } else {
    expect(run.status).toBe("pending_approval");
  }

  const response = await request.get(`${apiURL}/api/payroll/runs/${run.id}`, auth(hrToken));
  return json<PayrollRun>(response, 200);
}

async function listItems(
  request: APIRequestContext,
  apiURL: string,
  token: string,
  runId: string,
): Promise<PayrollItem[]> {
  const response = await request.get(`${apiURL}/api/payroll/runs/${runId}/items`, auth(token));
  return json<PayrollItem[]>(response, 200);
}

test.beforeAll(async ({ request }) => {
  const response = await request.post(`${DEFAULT_API_URL}/auth/login`, {
    data: { email: TEST_USERS.admin.email, password: TEST_PASSWORD },
  });
  expect(response.status()).toBe(200);
});

test.describe("employee movements", () => {
  test("HR can record promotion and salary-adjustment movements and list them", async ({ request, apiURL, hrToken, seedData }) => {
    const promotion = await recordMovement(request, apiURL, hrToken, seedData.employee.employeeId, "promotion", { position: "Senior Engineer", base_salary: 6500 }, "Promotion after review");
    const adjustment = await recordMovement(request, apiURL, hrToken, seedData.employee.employeeId, "salary_adjustment", { base_salary: 7000 }, "Annual salary adjustment");

    const response = await request.get(`${apiURL}/api/movements?employee_id=${seedData.employee.employeeId}`, auth(hrToken));
    const movements = await json<Movement[]>(response, 200);
    expect(movements.some((movement) => movement.id === promotion.id && movement.movement_type === "promotion")).toBeTruthy();
    expect(movements.some((movement) => movement.id === adjustment.id && movement.movement_type === "salary_adjustment")).toBeTruthy();
  });

  test("an employee can view their own movement history", async ({ request, apiURL, hrToken, employeeToken, seedData }) => {
    const movement = await recordMovement(request, apiURL, hrToken, seedData.employee.employeeId, "transfer", { department: "Engineering" }, "Team transfer");
    const response = await request.get(`${apiURL}/api/employees/${seedData.employee.employeeId}/movements`, auth(employeeToken));
    const movements = await json<Movement[]>(response, 200);
    expect(movements.some((item) => item.id === movement.id)).toBeTruthy();
    expect(movements.every((item) => item.employee_id === seedData.employee.employeeId)).toBeTruthy();
  });

  test("admin can approve an employee movement", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const movement = await recordMovement(request, apiURL, hrToken, seedData.employee.employeeId, "promotion", { position: "Lead Engineer", base_salary: 8000 }, "Promotion approval test");
    const approved = await approveMovement(request, apiURL, adminToken, movement.id);
    expect(approved.status).toBe("approved");
    expect(approved.approved_by).toBeTruthy();
  });

  test("manager can initiate a movement request for a direct report", async ({ request, apiURL, managerToken, seedData }) => {
    const movement = await recordMovement(request, apiURL, managerToken, seedData.employee.employeeId, "promotion", { position: "Senior Engineer" }, "Manager promotion request");
    expect(movement.status).toBe("pending");
    expect(movement.employee_id).toBe(seedData.employee.employeeId);
  });
});

test.describe("payroll run lifecycle", () => {
  test("HR can create and process a run, then admin can approve and lock it", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    await seedPayrollSalaries(request, apiURL, hrToken, adminToken, seedData);
    const created = await createRun(request, apiURL, hrToken, uniquePeriod());
    expect(["draft", "pending_approval"]).toContain(created.status);

    let pending = created;
    if (created.status === "draft") {
      const processedResponse = await request.put(`${apiURL}/api/payroll/runs/${created.id}/process`, auth(hrToken));
      pending = await json<PayrollRun>(processedResponse, 200);
    }
    expect(pending.status).toBe("pending_approval");

    const approvedResponse = await request.put(`${apiURL}/api/payroll/runs/${created.id}/approve`, auth(adminToken));
    const approved = await json<PayrollRun>(approvedResponse, 200);
    expect(approved.status).toBe("approved");

    const lockedResponse = await request.put(`${apiURL}/api/payroll/runs/${created.id}/lock`, auth(adminToken));
    const locked = await json<PayrollRun>(lockedResponse, 200);
    expect(locked.status).toBe("locked");
  });

  test("a locked payroll run cannot be modified", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const approved = await request.put(`${apiURL}/api/payroll/runs/${run.id}/approve`, auth(adminToken));
    expect(approved.status()).toBe(200);
    const locked = await request.put(`${apiURL}/api/payroll/runs/${run.id}/lock`, auth(adminToken));
    expect(locked.status()).toBe(200);
    const items = await listItems(request, apiURL, hrToken, run.id);
    expect(items.length).toBeGreaterThan(0);

    const override = await request.put(
      `${apiURL}/api/payroll/items/${items[0].id}/override`,
      jsonAuth(hrToken, { base_salary: items[0].base_salary + 100, notes: "Must be rejected after lock" }),
    );
    expect([400, 409]).toContain(override.status());
  });

  test("HR can override a payroll item with a justification", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const items = await listItems(request, apiURL, hrToken, run.id);
    const item = items[0];
    const response = await request.put(
      `${apiURL}/api/payroll/items/${item.id}/override`,
      jsonAuth(hrToken, { overtime_pay: 250, notes: "Approved overtime correction" }),
    );
    const updated = await json<PayrollItem>(response, 200);
    expect(updated.overtime_pay).toBe(250);
    expect(updated.notes).toBe("Approved overtime correction");
    expect(updated.net_pay).toBeCloseTo(updated.gross_pay - updated.total_deductions, 2);
  });

  test("payroll totals equal the sum of processed items", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const items = await listItems(request, apiURL, hrToken, run.id);
    expect(items.length).toBe(4);
    expect(run.total_employees).toBe(items.length);
    expect(run.total_gross).toBeCloseTo(items.reduce((sum, item) => sum + item.gross_pay, 0), 2);
    expect(run.total_deductions).toBeCloseTo(items.reduce((sum, item) => sum + item.total_deductions, 0), 2);
    expect(run.total_net).toBeCloseTo(items.reduce((sum, item) => sum + item.net_pay, 0), 2);
  });
});

test.describe("payroll items and payslips", () => {
  test("a processed run has one item per employee with correct net-pay calculations", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const items = await listItems(request, apiURL, hrToken, run.id);
    expect(items.map((item) => item.employee_id)).toEqual(expect.arrayContaining([
      seedData.admin.employeeId,
      seedData.hr.employeeId,
      seedData.manager.employeeId,
      seedData.employee.employeeId,
    ]));
    for (const item of items) {
      expect(item.gross_pay).toBeCloseTo(item.base_salary + item.overtime_pay + item.shift_allowance + item.bonus + item.other_earnings, 2);
      expect(item.total_deductions).toBeCloseTo(item.tax_deduction + item.social_security + item.other_deductions, 2);
      expect(item.net_pay).toBeCloseTo(item.gross_pay - item.total_deductions, 2);
    }
  });

  test("employee can view their own payslip with earnings, deductions, and net pay", async ({ request, apiURL, hrToken, adminToken, employeeToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const response = await request.get(`${apiURL}/api/reports/payslip/${seedData.employee.employeeId}/${run.id}`, auth(employeeToken));
    const payslip = await json<Payslip>(response, 200);
    expect(payslip.employee.id).toBe(seedData.employee.employeeId);
    expect(payslip.earnings.total).toBeGreaterThan(0);
    expect(payslip.deductions.total).toBeGreaterThanOrEqual(0);
    expect(payslip.net_pay).toBeCloseTo(payslip.earnings.total - payslip.deductions.total, 2);
  });

  test("HR can generate payslips for all employees and admin can see delivery status", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const response = await request.get(`${apiURL}/api/reports/payslips/${run.id}`, auth(hrToken));
    const payslips = await json<Array<{ employee_id: string; net_pay: number; status: string }>>(response, 200);
    expect(payslips).toHaveLength(4);
    expect(payslips.every((payslip) => payslip.net_pay >= 0 && payslip.status === run.status)).toBeTruthy();

    const adminResponse = await request.get(`${apiURL}/api/reports/payslips/${run.id}`, auth(adminToken));
    const adminPayslips = await json<Array<{ status: string }>>(adminResponse, 200);
    expect(adminPayslips.every((payslip) => payslip.status)).toBeTruthy();
  });

  test("employee can open the payslip page", async ({ page, request, apiURL, hrToken, adminToken, seedData }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "The page must use the employee storage state.");
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    await page.goto(`/reports/payslip/${seedData.employee.employeeId}?period=${run.id}`);
    await expect(page.getByText("Payslip", { exact: true })).toBeVisible();
    await expect(page.getByText("Net Pay", { exact: true })).toBeVisible();
  });
});

test.describe("payroll reports", () => {
  test("HR can generate a department payroll summary", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const response = await request.get(`${apiURL}/api/reports/payroll-summary?period=${run.id}&dept=Engineering`, auth(hrToken));
    const summary = await json<SummaryRow[]>(response, 200);
    expect(summary.length).toBeGreaterThan(0);
    for (const row of summary) {
      expect(row.headcount).toBeGreaterThan(0);
      expect(row.total_gross).toBeGreaterThanOrEqual(row.total_net);
      expect(row.average).toBeGreaterThanOrEqual(0);
    }
  });

  test("HR can compare payroll across two periods", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const first = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const second = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const response = await request.get(`${apiURL}/api/reports/payroll-comparison?period1=${first.id}&period2=${second.id}`, auth(hrToken));
    const comparison = await json<JsonObject>(response, 200);
    expect(comparison.period1).toBeTruthy();
    expect(comparison.period2).toBeTruthy();
    expect(comparison.deltas).toBeTruthy();
  });

  test("admin export endpoint exists for CSV reports", async ({ request, apiURL, adminToken }) => {
    const response = await request.get(`${apiURL}/api/reports/export/payroll-summary?format=csv`, auth(adminToken));
    const body = await json<{ type: string; status: string }>(response, 200);
    expect(body.type).toBe("payroll-summary");
    expect(body.status).toBe("stub");
  });
});

test.describe("role-based payroll access", () => {
  test("employee cannot initiate or approve payroll runs", async ({ request, apiURL, employeeToken, adminToken, hrToken, seedData }) => {
    const createResponse = await request.post(`${apiURL}/api/payroll/runs`, jsonAuth(employeeToken, { period_start: uniquePeriod().start, period_end: uniquePeriod().end }));
    expect(createResponse.status()).toBe(403);

    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const approveResponse = await request.put(`${apiURL}/api/payroll/runs/${run.id}/approve`, auth(employeeToken));
    expect(approveResponse.status()).toBe(403);
  });

  test("non-admin roles cannot lock payroll runs", async ({ request, apiURL, managerToken, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const managerResponse = await request.put(`${apiURL}/api/payroll/runs/${run.id}/lock`, auth(managerToken));
    expect(managerResponse.status()).toBe(403);
    const hrResponse = await request.put(`${apiURL}/api/payroll/runs/${run.id}/lock`, auth(hrToken));
    expect(hrResponse.status()).toBe(403);
  });

  test("manager payroll access is aggregate-only and exposes no individual salary fields", async ({ request, apiURL, managerToken, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const response = await request.get(`${apiURL}/api/reports/payroll-summary?period=${run.id}`, auth(managerToken));
    expect(response.status()).toBe(200);
    const rows = await response.json() as SummaryRow[];
    expect(rows.every((row) => !("base_salary" in row) && !("employee_id" in row))).toBeTruthy();
  });
});

test.describe("payroll edge cases", () => {
  test("a mid-period hire is represented in the payroll calculation", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const period = uniquePeriod();
    const movement = await recordMovement(request, apiURL, hrToken, seedData.employee.employeeId, "hire", { base_salary: 6000, hire_date: period.start }, "Mid-period hire fixture");
    await approveMovement(request, apiURL, adminToken, movement.id);
    const run = await createRun(request, apiURL, hrToken, period);
    const items = await listItems(request, apiURL, hrToken, run.id);
    const item = items.find((candidate) => candidate.employee_id === seedData.employee.employeeId);
    expect(item).toBeTruthy();
    expect(item?.base_salary).toBeGreaterThan(0);
  });

  test("a payroll period with no attendance data still produces a run and items", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const items = await listItems(request, apiURL, hrToken, run.id);
    expect(items).toHaveLength(4);
    expect(run.status).toBe("pending_approval");
  });

  test("approving an already-approved run returns an error", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    const first = await request.put(`${apiURL}/api/payroll/runs/${run.id}/approve`, auth(adminToken));
    expect(first.status()).toBe(200);
    const second = await request.put(`${apiURL}/api/payroll/runs/${run.id}/approve`, auth(adminToken));
    expect([400, 409]).toContain(second.status());
  });

  test("modifying a locked run returns an error", async ({ request, apiURL, hrToken, adminToken, seedData }) => {
    const run = await createProcessedRun(request, apiURL, hrToken, adminToken, seedData);
    await request.put(`${apiURL}/api/payroll/runs/${run.id}/approve`, auth(adminToken));
    await request.put(`${apiURL}/api/payroll/runs/${run.id}/lock`, auth(adminToken));
    const response = await request.put(`${apiURL}/api/payroll/runs/${run.id}/process`, auth(hrToken));
    expect([400, 409]).toContain(response.status());
  });
});
