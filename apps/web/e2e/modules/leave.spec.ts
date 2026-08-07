import { test, expect } from "../fixtures";
import { getSeedData, TEST_USERS, TEST_PASSWORD, DEFAULT_API_URL } from "../seed";

type ApiResponse = {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
};

type LeaveRequestResponse = {
  id: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  days: number;
  status: string;
  reason?: string;
  rejection_reason?: string;
};

type LeaveBalanceResponse = {
  leave_type_id: string;
  leave_type_name: string;
  balance: number;
  used?: number;
};

type LeaveTypeResponse = {
  id: string;
  name: string;
  code: string;
  accrual_rate: number;
  max_balance: number;
  carryover_allowed: boolean;
  max_carryover: number;
  is_active: boolean;
};

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

function apiUrl(base: string, path: string): string {
  return `${base}/api${path}`;
}

function dateOffset(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function datesFrom(start: number, length = 1): { start_date: string; end_date: string } {
  return { start_date: dateOffset(start), end_date: dateOffset(start + length - 1) };
}

async function errorText(response: ApiResponse): Promise<string> {
  const body = await response.json().catch(() => undefined);
  return typeof body === "object" && body !== null && "error" in body
    ? String(body.error)
    : JSON.stringify(body);
}

async function expectApiError(response: ApiResponse, message: string): Promise<void> {
  expect(response.ok(), await errorText(response)).toBeFalsy();
  expect(await errorText(response)).toContain(message);
}

async function createLeaveRequest(
  request: {
    post: (url: string, options?: { headers?: Record<string, string>; data?: unknown }) => Promise<ApiResponse>;
  },
  token: string,
  leaveTypeId: string,
  dates: { start_date: string; end_date: string },
  reason?: string,
): Promise<LeaveRequestResponse> {
  const response = await request.post(apiUrl(DEFAULT_API_URL, "/leave-requests"), {
    headers: auth(token),
    data: { leave_type_id: leaveTypeId, ...dates, reason },
  });
  expect(response.ok(), await errorText(response)).toBeTruthy();
  return (await response.json()) as LeaveRequestResponse;
}

let seededEmployeeId = "";

test.beforeAll(async () => {
  seededEmployeeId = (await getSeedData()).employee.employeeId;
});

test.describe("Leave balance", () => {
  test("employee can view their own balance at /leave/balance", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs against the employee-authenticated UI project");

    await page.goto("/leave/balance");
    await expect(page).toHaveURL(/\/leave\/balance/);
    await expect(page.getByRole("heading", { name: "Leave Balance" })).toBeVisible();
    await expect(page.getByText("Annual Leave", { exact: true })).toBeVisible();
    await expect(page.getByText("Sick Leave", { exact: true })).toBeVisible();
  });

  test("balance contains Annual Leave and Sick Leave", async ({ request, employeeToken, seedData }) => {
    const response = await request.get(apiUrl(DEFAULT_API_URL, `/employees/${seedData.employee.employeeId}/leave-balance`), {
      headers: auth(employeeToken),
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    const balances = (await response.json()) as LeaveBalanceResponse[];
    expect(balances.map((balance) => balance.leave_type_name)).toEqual(
      expect.arrayContaining(["Annual Leave", "Sick Leave"]),
    );
  });

  test("admin can view any employee's balance via API", async ({ request, adminToken, seedData }) => {
    const login = await request.post(`${DEFAULT_API_URL}/auth/login`, {
      data: { email: TEST_USERS.admin.email, password: TEST_PASSWORD },
    });
    expect(login.ok(), await errorText(login)).toBeTruthy();
    const loginBody = (await login.json()) as { access_token: string };
    const response = await request.get(apiUrl(DEFAULT_API_URL, `/employees/${seedData.employee.employeeId}/leave-balance`), {
      headers: auth(loginBody.access_token || adminToken),
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    expect(await response.json()).toBeInstanceOf(Array);
  });

  test("HR can view any employee's balance via API", async ({ request, hrToken, seedData }) => {
    const response = await request.get(apiUrl(DEFAULT_API_URL, `/employees/${seedData.employee.employeeId}/leave-balance`), {
      headers: auth(hrToken),
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    expect(await response.json()).toBeInstanceOf(Array);
  });
});

test.describe("Leave request submission", () => {
  test("employee can submit a leave request via API", async ({ request, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const dates = datesFrom(10);
    const created = await createLeaveRequest(
      request,
      employeeToken,
      seedData.leaveTypeIds.annual,
      dates,
      "Annual leave submitted through the API",
    );
    expect(created.employee_id).toBe(seedData.employee.employeeId);
    expect(created.leave_type_id).toBe(seedData.leaveTypeIds.annual);
    expect(created.status).toBe("pending");
    expect(created.start_date).toContain(dates.start_date);
    expect(created.end_date).toContain(dates.end_date);
  });

  test("employee can submit a leave request via the UI", async ({ page, seedData }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs against the employee-authenticated UI project");

    const dates = datesFrom(12, 2);
    await page.goto("/leave/requests/new");
    await expect(page.getByRole("heading", { name: "New Leave Request" })).toBeVisible();

    await page.locator('button[role="combobox"]').first().click();
    await page.getByRole("option", { name: "Annual Leave" }).click();
    await page.getByLabel("Start Date *").fill(dates.start_date);
    await page.getByLabel("End Date *").fill(dates.end_date);
    await page.getByLabel("Reason").fill(`UI request ${seedData.leaveTypeIds.annual}`);
    await page.getByRole("button", { name: "Submit Request" }).click();

    await expect(page).toHaveURL(/\/leave\/requests$/);
    await expect(page.getByText("Leave Requests", { exact: true })).toBeVisible();
  });

  test("request with insufficient balance is rejected", async ({ request, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const response = await request.post(apiUrl(DEFAULT_API_URL, "/leave-requests"), {
      headers: auth(employeeToken),
      data: { leave_type_id: seedData.leaveTypeIds.annual, ...datesFrom(20, 100) },
    });
    await expectApiError(response, "insufficient leave balance");
  });

  test.fixme("request with overlapping dates is warned or rejected", async () => {
    // API does not implement overlap detection yet.
  });

  test("request for past dates is rejected", async ({ request, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const response = await request.post(apiUrl(DEFAULT_API_URL, "/leave-requests"), {
      headers: auth(employeeToken),
      data: { leave_type_id: seedData.leaveTypeIds.annual, ...datesFrom(-5, 2) },
    });
    await expectApiError(response, "past");
  });

  test("a submitted request is pending", async ({ request, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const created = await createLeaveRequest(
      request,
      employeeToken,
      seedData.leaveTypeIds.sick,
      datesFrom(50),
      "Pending status check",
    );
    expect(created.status).toBe("pending");

    const list = await request.get(apiUrl(DEFAULT_API_URL, `/leave-requests?employee_id=${seedData.employee.employeeId}`), {
      headers: auth(employeeToken),
    });
    expect(list.ok(), await errorText(list)).toBeTruthy();
    const requests = (await list.json()) as LeaveRequestResponse[];
    expect(requests.some((leaveRequest) => leaveRequest.id === created.id && leaveRequest.status === "pending")).toBeTruthy();
  });
});

test.describe("Leave approval flow", () => {
  test("manager can view pending leave requests at /leave/requests", async ({ request, managerToken }) => {
    const response = await request.get(apiUrl(DEFAULT_API_URL, "/leave-requests?status=pending"), {
      headers: auth(managerToken),
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    expect(await response.json()).toBeInstanceOf(Array);
  });

  test("manager can approve a leave request", async ({ request, managerToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.annual, datesFrom(60));
    const response = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/approve`), {
      headers: auth(managerToken),
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    const approved = (await response.json()) as LeaveRequestResponse;
    expect(approved.status).toBe("approved");
  });

  test("manager can reject a leave request with a comment", async ({ request, managerToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.sick, datesFrom(70));
    const comment = "Coverage is not available for these dates";
    const response = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/reject`), {
      headers: auth(managerToken),
      data: { rejection_reason: comment },
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    const rejected = (await response.json()) as LeaveRequestResponse;
    expect(rejected.status).toBe("rejected");
    expect(rejected.rejection_reason).toBe(comment);
  });

  test("approval deducts leave balance", async ({ request, managerToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const beforeResponse = await request.get(apiUrl(DEFAULT_API_URL, `/employees/${seedData.employee.employeeId}/leave-balance`), {
      headers: auth(employeeToken),
    });
    expect(beforeResponse.ok(), await errorText(beforeResponse)).toBeTruthy();
    const before = (await beforeResponse.json()) as LeaveBalanceResponse[];
    const beforeAnnual = before.find((balance) => balance.leave_type_id === seedData.leaveTypeIds.annual);
    expect(beforeAnnual).toBeDefined();

    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.annual, datesFrom(80, 2));
    const approval = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/approve`), {
      headers: auth(managerToken),
    });
    expect(approval.ok(), await errorText(approval)).toBeTruthy();
    const approved = (await approval.json()) as LeaveRequestResponse;

    const afterResponse = await request.get(apiUrl(DEFAULT_API_URL, `/employees/${seedData.employee.employeeId}/leave-balance`), {
      headers: auth(employeeToken),
    });
    expect(afterResponse.ok(), await errorText(afterResponse)).toBeTruthy();
    const after = (await afterResponse.json()) as LeaveBalanceResponse[];
    const afterAnnual = after.find((balance) => balance.leave_type_id === seedData.leaveTypeIds.annual);
    expect(afterAnnual?.balance).toBe((beforeAnnual as LeaveBalanceResponse).balance - approved.days);
  });

  test("admin can approve and reject leave requests", async ({ request, adminToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const approvalRequest = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.sick, datesFrom(90));
    const approval = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${approvalRequest.id}/approve`), {
      headers: auth(adminToken),
    });
    expect(approval.ok(), await errorText(approval)).toBeTruthy();
    expect((await approval.json() as LeaveRequestResponse).status).toBe("approved");

    const rejectionRequest = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.sick, datesFrom(91));
    const rejection = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${rejectionRequest.id}/reject`), {
      headers: auth(adminToken),
      data: { rejection_reason: "Rejected by administrator" },
    });
    expect(rejection.ok(), await errorText(rejection)).toBeTruthy();
    expect((await rejection.json() as LeaveRequestResponse).status).toBe("rejected");
  });
});

test.describe("Leave cancellation", () => {
  test("employee can cancel a pending leave request", async ({ request, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.sick, datesFrom(100));
    const response = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/cancel`), {
      headers: auth(employeeToken),
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    expect((await response.json() as LeaveRequestResponse).status).toBe("cancelled");
  });

  test("employee can cancel an approved leave request before it is taken", async ({ request, adminToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.sick, datesFrom(110));
    const approval = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/approve`), {
      headers: auth(adminToken),
    });
    expect(approval.ok(), await errorText(approval)).toBeTruthy();

    const cancellation = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/cancel`), {
      headers: auth(employeeToken),
    });
    expect(cancellation.ok(), await errorText(cancellation)).toBeTruthy();
    expect((await cancellation.json() as LeaveRequestResponse).status).toBe("cancelled");
  });

  test("cancellation restores an approved request's leave balance", async ({ request, adminToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const beforeResponse = await request.get(apiUrl(DEFAULT_API_URL, `/employees/${seedData.employee.employeeId}/leave-balance`), {
      headers: auth(employeeToken),
    });
    expect(beforeResponse.ok(), await errorText(beforeResponse)).toBeTruthy();
    const before = (await beforeResponse.json()) as LeaveBalanceResponse[];
    const beforeSick = before.find((balance) => balance.leave_type_id === seedData.leaveTypeIds.sick);
    expect(beforeSick).toBeDefined();

    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.sick, datesFrom(120, 2));
    const approval = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/approve`), {
      headers: auth(adminToken),
    });
    expect(approval.ok(), await errorText(approval)).toBeTruthy();
    const approved = (await approval.json()) as LeaveRequestResponse;

    const cancelled = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/cancel`), {
      headers: auth(employeeToken),
    });
    expect(cancelled.ok(), await errorText(cancelled)).toBeTruthy();

    const afterResponse = await request.get(apiUrl(DEFAULT_API_URL, `/employees/${seedData.employee.employeeId}/leave-balance`), {
      headers: auth(employeeToken),
    });
    expect(afterResponse.ok(), await errorText(afterResponse)).toBeTruthy();
    const after = (await afterResponse.json()) as LeaveBalanceResponse[];
    const afterSick = after.find((balance) => balance.leave_type_id === seedData.leaveTypeIds.sick);
    expect(afterSick?.balance).toBe((beforeSick as LeaveBalanceResponse).balance);
    expect(approved.status).toBe("approved");
  });

  test("admin can cancel any employee leave request", async ({ request, adminToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.annual, datesFrom(130));
    const response = await request.put(apiUrl(DEFAULT_API_URL, `/leave-requests/${created.id}/cancel`), {
      headers: auth(adminToken),
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    expect((await response.json() as LeaveRequestResponse).status).toBe("cancelled");
  });
});

test.describe("Leave types management", () => {
  test("admin can view leave types at /leave/types", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Runs against the admin-authenticated UI project");

    await page.goto("/leave/types");
    await expect(page).toHaveURL(/\/leave\/types/);
    await expect(page.getByRole("heading", { name: "Leave Types" })).toBeVisible();
    await expect(page.getByText("Annual Leave", { exact: true })).toBeVisible();
    await expect(page.getByText("Sick Leave", { exact: true })).toBeVisible();
  });

  test("admin can create and update a leave type", async ({ request, adminToken }) => {
    test.skip(test.info().project.name !== "admin", "Runs in the admin project");
    const suffix = Date.now().toString(36).slice(-6).toUpperCase();
    const createdResponse = await request.post(apiUrl(DEFAULT_API_URL, "/leave-types"), {
      headers: auth(adminToken),
      data: {
        name: `Personal Leave ${suffix}`,
        code: `PL${suffix}`,
        accrual_rate: 1,
        max_balance: 12,
        carryover_allowed: false,
        max_carryover: 0,
        is_active: true,
      },
    });
    expect(createdResponse.ok(), await errorText(createdResponse)).toBeTruthy();
    const created = (await createdResponse.json()) as LeaveTypeResponse;
    expect(created.name).toBe(`Personal Leave ${suffix}`);

    const updatedResponse = await request.put(apiUrl(DEFAULT_API_URL, `/leave-types/${created.id}`), {
      headers: auth(adminToken),
      data: { name: `Updated Personal Leave ${suffix}`, code: created.code, accrual_rate: 1.5, max_balance: 14, carryover_allowed: false, max_carryover: 0, is_active: true },
    });
    expect(updatedResponse.ok(), await errorText(updatedResponse)).toBeTruthy();
    const updated = (await updatedResponse.json()) as LeaveTypeResponse;
    expect(updated.name).toBe(`Updated Personal Leave ${suffix}`);
    expect(updated.accrual_rate).toBe(1.5);
    expect(updated.max_balance).toBe(14);
  });

  test("employee and manager cannot access the leave types page", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "admin" || testInfo.project.name === "hr", "Staff projects are allowed to view leave types");

    await page.goto("/leave/types");
    await expect(page).not.toHaveURL(/\/leave\/types/);
  });
});

test.describe("Role-based access", () => {
  test("employee sees only their own requests", async ({ request, employeeToken, seedData }) => {
    const response = await request.get(apiUrl(DEFAULT_API_URL, "/leave-requests"), { headers: auth(employeeToken) });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    const requests = (await response.json()) as LeaveRequestResponse[];
    expect(requests.every((leaveRequest) => leaveRequest.employee_id === seedData.employee.employeeId)).toBeTruthy();
  });

  test("manager sees team requests", async ({ request, managerToken, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.annual, datesFrom(140));
    const response = await request.get(apiUrl(DEFAULT_API_URL, "/leave-requests"), { headers: auth(managerToken) });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    const requests = (await response.json()) as LeaveRequestResponse[];
    expect(requests.some((leaveRequest) => leaveRequest.id === created.id)).toBeTruthy();
  });

  test("admin and HR see all requests", async ({ request, adminToken, hrToken, employeeToken, managerToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const employeeRequest = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.sick, datesFrom(150));
    const managerRequest = await createLeaveRequest(request, managerToken, seedData.leaveTypeIds.sick, datesFrom(151));

    const adminResponse = await request.get(apiUrl(DEFAULT_API_URL, "/leave-requests"), { headers: auth(adminToken) });
    const hrResponse = await request.get(apiUrl(DEFAULT_API_URL, "/leave-requests"), { headers: auth(hrToken) });
    expect(adminResponse.ok(), await errorText(adminResponse)).toBeTruthy();
    expect(hrResponse.ok(), await errorText(hrResponse)).toBeTruthy();
    const adminRequests = (await adminResponse.json()) as LeaveRequestResponse[];
    const hrRequests = (await hrResponse.json()) as LeaveRequestResponse[];
    for (const id of [employeeRequest.id, managerRequest.id]) {
      expect(adminRequests.some((leaveRequest) => leaveRequest.id === id)).toBeTruthy();
      expect(hrRequests.some((leaveRequest) => leaveRequest.id === id)).toBeTruthy();
    }
  });

  test("employee cannot approve or reject requests", async ({ request, employeeToken, seedData }) => {
    const response = await request.put(apiUrl(DEFAULT_API_URL, "/leave-requests/not-a-request/approve"), {
      headers: auth(employeeToken),
    });
    expect(response.status()).toBe(403);

    const rejection = await request.put(apiUrl(DEFAULT_API_URL, "/leave-requests/not-a-request/reject"), {
      headers: auth(employeeToken),
      data: { rejection_reason: "Should not be accepted" },
    });
    expect(rejection.status()).toBe(403);
    expect(seedData.employee.employeeId).toBe(seededEmployeeId);
  });
});

test.describe("Leave edge cases", () => {
  test("half-day leave uses a partial deduction", async ({ request, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const response = await request.post(apiUrl(DEFAULT_API_URL, "/leave-requests"), {
      headers: auth(employeeToken),
      data: {
        leave_type_id: seedData.leaveTypeIds.annual,
        ...datesFrom(160),
        days: 0.5,
        half_day: true,
        reason: "Half-day leave",
      },
    });
    expect(response.ok(), await errorText(response)).toBeTruthy();
    const created = (await response.json()) as LeaveRequestResponse;
    expect(created.days).toBe(0.5);
  });

  test("leave request can span multiple days", async ({ request, employeeToken, seedData }) => {
    test.skip(test.info().project.name !== "admin", "Runs once in the admin project");
    const dates = datesFrom(170, 3);
    const created = await createLeaveRequest(request, employeeToken, seedData.leaveTypeIds.annual, dates, "Three-day leave");
    expect(created.days).toBe(3);
    expect(created.start_date).toContain(dates.start_date);
    expect(created.end_date).toContain(dates.end_date);
  });

  test.fixme("leave on a company holiday is excluded from the count", async () => {
    // API does not subtract holidays from leave day count yet.
  });
});
