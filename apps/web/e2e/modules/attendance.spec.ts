import { test, expect } from "../fixtures";
import { getSeedData, TEST_USERS, TEST_PASSWORD, DEFAULT_API_URL } from "../seed";

type ApiResponse = {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
};

type ApiRequest = {
  get(...args: any[]): Promise<ApiResponse>;
  post(...args: any[]): Promise<ApiResponse>;
  put(...args: any[]): Promise<ApiResponse>;
};

type AttendanceRecord = {
  id: string;
  employee_id: string;
  attendance_date: string;
  clock_in: string | null;
  clock_out: string | null;
  status: string;
  hours_worked: number | null;
  overtime_hours: number;
};

type Correction = {
  id: string;
  attendance_record_id: string;
  reason: string;
  status: string;
};

type Holiday = {
  id: string;
  name: string;
  holiday_date: string;
  is_recurring: boolean;
};

function apiRoot(apiURL: string) {
  return apiURL || DEFAULT_API_URL;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function json<T>(response: ApiResponse) {
  return (await response.json()) as T;
}

function list<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "object" && value !== null && "data" in value) {
    const data = (value as { data?: unknown }).data;
    return Array.isArray(data) ? (data as T[]) : [];
  }
  return [];
}

function today() {
  return new Date().toISOString().split("T")[0];
}

function dateInDays(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split("T")[0];
}

function timestamp(hour: number, minute = 0) {
  return `${today()}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`;
}

async function myAttendance(request: ApiRequest, apiURL: string, token: string) {
  const response = await request.get(`${apiRoot(apiURL)}/api/attendance/my`, {
    headers: auth(token),
    params: { from: today(), to: today() },
  });
  expect(response.ok()).toBeTruthy();
  return list<AttendanceRecord>(await json(response));
}

async function ensureEmployeeRecord(
  request: ApiRequest,
  apiURL: string,
  employeeToken: string,
) {
  const existing = (await myAttendance(request, apiURL, employeeToken))[0];
  if (existing) return existing;

  const response = await request.post(`${apiRoot(apiURL)}/api/attendance/clock-in`, {
    headers: auth(employeeToken),
    data: { notes: `E2E clock-in ${Date.now()}` },
  });
  expect([201, 409]).toContain(response.status());
  return (await myAttendance(request, apiURL, employeeToken))[0];
}

async function ensureClockedOut(
  request: ApiRequest,
  apiURL: string,
  employeeToken: string,
) {
  const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
  if (record && !record.clock_out) {
    const response = await request.post(`${apiRoot(apiURL)}/api/attendance/clock-out`, {
      headers: auth(employeeToken),
      data: { notes: `E2E clock-out ${Date.now()}` },
    });
    expect(response.status()).toBe(200);
    return await myAttendance(request, apiURL, employeeToken).then((records) => records[0]);
  }
  return record;
}

async function submitCorrection(
  request: ApiRequest,
  apiURL: string,
  employeeToken: string,
  attendanceRecordId: string,
  reason: string,
  requested = true,
) {
  const response = await request.post(`${apiRoot(apiURL)}/api/attendance/corrections`, {
    headers: auth(employeeToken),
    data: {
      attendance_record_id: attendanceRecordId,
      requested_clock_in: requested ? timestamp(8, 30) : undefined,
      requested_clock_out: requested ? timestamp(17, 30) : undefined,
      reason,
    },
  });
  expect(response.status()).toBe(201);
  return json<Correction>(response);
}

test.describe("Attendance clock in and out", () => {
  test("employee can clock in through the API and creates a present record", async ({
    request,
    apiURL,
    employeeToken,
    seedData,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs in the employee project");
    const persistedSeed = await getSeedData();
    expect(persistedSeed.employee.employeeId).toBe(seedData.employee.employeeId);

    const before = (await myAttendance(request, apiURL, employeeToken)).find(
      (record) => record.attendance_date === today(),
    );
    if (!before) {
      const response = await request.post(`${apiRoot(apiURL)}/api/attendance/clock-in`, {
        headers: auth(employeeToken),
        data: { notes: `E2E unique clock-in ${Date.now()}` },
      });
      expect(response.status()).toBe(201);
    }

    const record = (await myAttendance(request, apiURL, employeeToken)).find(
      (item) => item.attendance_date === today(),
    );
    expect(record).toBeDefined();
    expect(record?.employee_id).toBe(seedData.employee.employeeId);
    expect(record?.status).toBe("present");
    expect(record?.clock_in).toBeTruthy();
  });

  test("employee can clock out through the API and hours worked are calculated", async ({
    request,
    apiURL,
    employeeToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs in the employee project");
    const record = await ensureClockedOut(request, apiURL, employeeToken);
    expect(record).toBeDefined();
    expect(record?.clock_in).toBeTruthy();
    expect(record?.clock_out).toBeTruthy();
    expect(typeof record?.hours_worked).toBe("number");
    expect(record?.hours_worked).toBeGreaterThanOrEqual(0);
  });

  test("double clock-in on the same day is handled with a conflict", async ({
    request,
    apiURL,
    employeeToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs in the employee project");
    const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
    expect(record).toBeDefined();

    const response = await request.post(`${apiRoot(apiURL)}/api/attendance/clock-in`, {
      headers: auth(employeeToken),
      data: { notes: `E2E duplicate clock-in ${Date.now()}` },
    });
    expect(response.status()).toBe(409);
  });

  test("clocking out without an open clock-in returns an error", async ({
    request,
    apiURL,
    employeeToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs in the employee project");
    await ensureClockedOut(request, apiURL, employeeToken);

    const response = await request.post(`${apiRoot(apiURL)}/api/attendance/clock-out`, {
      headers: auth(employeeToken),
      data: { notes: `E2E clock-out without clock-in ${Date.now()}` },
    });
    expect(response.status()).toBe(400);
  });

  test("employee can view their own attendance at /attendance/my", async ({
    page,
    request,
    apiURL,
    employeeToken,
  }) => {
    test.skip(test.info().project.name !== "employee", "Runs in the employee project");
    await ensureEmployeeRecord(request, apiURL, employeeToken);
    await page.goto("/attendance/my");
    await expect(page).toHaveURL(/\/attendance\/my$/);
    await expect(page.getByRole("heading", { name: "My Attendance" })).toBeVisible();
    await expect(page.getByText(today(), { exact: true })).toBeVisible();
    await expect(page.getByText("present", { exact: true }).first()).toBeVisible();
  });
});

test.describe("Attendance views", () => {
  test("employee sees the attendance calendar and status", async ({
    page,
    request,
    apiURL,
    employeeToken,
  }) => {
    test.skip(test.info().project.name !== "employee", "Runs in the employee project");
    await ensureEmployeeRecord(request, apiURL, employeeToken);
    await page.goto("/attendance/my");
    await expect(page.getByRole("heading", { name: "My Attendance" })).toBeVisible();
    await expect(page.getByText("present", { exact: true }).first()).toBeVisible();
  });

  test("manager can view team attendance and filter by date range", async ({
    page,
    request,
    apiURL,
    employeeToken,
    managerToken,
  }) => {
    test.skip(test.info().project.name !== "manager", "Runs in the manager project");
    await ensureEmployeeRecord(request, apiURL, employeeToken);

    const response = await request.get(`${apiRoot(apiURL)}/api/attendance/team`, {
      headers: auth(managerToken),
      params: { from: today(), to: today() },
    });
    expect(response.status()).toBe(200);
    const records = list<AttendanceRecord>(await json(response));
    expect(records.some((record) => record.attendance_date === today())).toBeTruthy();
    expect(records.every((record) => record.attendance_date >= today())).toBeTruthy();

    await page.goto("/attendance/team");
    await expect(page).toHaveURL(/\/attendance\/team$/);
    await expect(page.getByRole("heading", { name: "Team Attendance" })).toBeVisible();
    await expect(page.getByText("Present", { exact: true })).toBeVisible();
  });

  test("admin and HR can view all attendance with status values", async ({
    page,
    request,
    apiURL,
    employeeToken,
    adminToken,
    hrToken,
  }) => {
    test.skip(!["admin", "hr"].includes(test.info().project.name), "Runs in admin and HR projects");
    await ensureEmployeeRecord(request, apiURL, employeeToken);
    const token = test.info().project.name === "admin" ? adminToken : hrToken;
    const response = await request.get(`${apiRoot(apiURL)}/api/attendance/all`, {
      headers: auth(token),
      params: { from: today(), to: today() },
    });
    expect(response.status()).toBe(200);
    const records = list<AttendanceRecord>(await json(response));
    expect(records.some((record) => record.status === "present")).toBeTruthy();

    await page.goto("/attendance/all");
    await expect(page).toHaveURL(/\/attendance\/all$/);
    await expect(page.getByRole("heading", { name: "All Attendance" })).toBeVisible();
    await expect(page.getByText("present", { exact: true }).first()).toBeVisible();
  });
});

test.describe("Attendance corrections", () => {
  test("employee can submit a correction request through the API", async ({
    request,
    apiURL,
    employeeToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs in the employee project");
    const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
    expect(record).toBeDefined();
    const correction = await submitCorrection(
      request,
      apiURL,
      employeeToken,
      record!.id,
      `E2E API correction ${Date.now()}`,
    );
    expect(correction.attendance_record_id).toBe(record!.id);
    expect(correction.status).toBe("pending");
  });

  test("employee can submit a correction through /attendance/corrections", async ({
    page,
    request,
    apiURL,
    employeeToken,
    managerToken,
  }) => {
    test.skip(test.info().project.name !== "employee", "Runs in the employee project");
    const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
    expect(record).toBeDefined();

    await page.goto("/attendance/corrections");
    await page.getByRole("button", { name: "New Correction" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: new RegExp(today()) }).click();
    const reason = `E2E UI correction ${Date.now()}`;
    await dialog.getByLabel("Reason *").fill(reason);
    await dialog.getByRole("button", { name: "Submit" }).click();
    await expect(dialog).toBeHidden();

    const response = await request.get(`${apiRoot(apiURL)}/api/attendance/corrections`, {
      headers: auth(managerToken),
      params: { status: "pending", employee_id: record!.employee_id },
    });
    expect(response.status()).toBe(200);
    const corrections = list<Correction>(await json(response));
    expect(corrections.some((item) => item.reason === reason && item.status === "pending")).toBeTruthy();
  });

  test("manager can view pending corrections and approve one", async ({
    page,
    request,
    apiURL,
    employeeToken,
    managerToken,
  }) => {
    test.skip(test.info().project.name !== "manager", "Runs in the manager project");
    const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
    expect(record).toBeDefined();
    const correction = await submitCorrection(
      request,
      apiURL,
      employeeToken,
      record!.id,
      `E2E manager approval ${Date.now()}`,
    );

    const pending = await request.get(`${apiRoot(apiURL)}/api/attendance/corrections`, {
      headers: auth(managerToken),
      params: { status: "pending" },
    });
    expect(pending.status()).toBe(200);
    expect(list<Correction>(await json(pending)).some((item) => item.id === correction.id)).toBeTruthy();

    await page.goto("/attendance/corrections");
    await expect(page.getByRole("heading", { name: "Correction Requests" })).toBeVisible();
    await expect(page.getByText(correction.reason, { exact: true })).toBeVisible();

    const approve = await request.put(
      `${apiRoot(apiURL)}/api/attendance/corrections/${correction.id}/approve`,
      { headers: auth(managerToken), data: { comment: "Approved by E2E manager" } },
    );
    expect(approve.status()).toBe(200);
    expect((await json<Correction>(approve)).status).toBe("approved");

    const updated = (await myAttendance(request, apiURL, employeeToken)).find(
      (item) => item.id === record!.id,
    );
    expect(updated?.clock_in).toBeTruthy();
    expect(updated?.clock_out).toBeTruthy();
    expect(typeof updated?.hours_worked).toBe("number");
  });

  test("manager can reject a correction and its status becomes rejected", async ({
    request,
    apiURL,
    employeeToken,
    managerToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "manager", "Runs in the manager project");
    const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
    expect(record).toBeDefined();
    const correction = await submitCorrection(
      request,
      apiURL,
      employeeToken,
      record!.id,
      `E2E manager rejection ${Date.now()}`,
      false,
    );
    const response = await request.put(
      `${apiRoot(apiURL)}/api/attendance/corrections/${correction.id}/reject`,
      { headers: auth(managerToken), data: { comment: "Rejected by E2E manager" } },
    );
    expect(response.status()).toBe(200);
    expect((await json<Correction>(response)).status).toBe("rejected");
  });

  test("admin can approve and reject correction requests", async ({
    request,
    apiURL,
    employeeToken,
    adminToken,
  }) => {
    test.skip(test.info().project.name !== "admin", "Runs in the admin project");
    const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
    expect(record).toBeDefined();
    const approved = await submitCorrection(
      request,
      apiURL,
      employeeToken,
      record!.id,
      `E2E admin approval ${Date.now()}`,
    );
    const approveResponse = await request.put(
      `${apiRoot(apiURL)}/api/attendance/corrections/${approved.id}/approve`,
      { headers: auth(adminToken), data: { comment: "Approved by E2E admin" } },
    );
    expect(approveResponse.status()).toBe(200);
    expect((await json<Correction>(approveResponse)).status).toBe("approved");

    const rejected = await submitCorrection(
      request,
      apiURL,
      employeeToken,
      record!.id,
      `E2E admin rejection ${Date.now()}`,
      false,
    );
    const rejectResponse = await request.put(
      `${apiRoot(apiURL)}/api/attendance/corrections/${rejected.id}/reject`,
      { headers: auth(adminToken), data: { comment: "Rejected by E2E admin" } },
    );
    expect(rejectResponse.status()).toBe(200);
    expect((await json<Correction>(rejectResponse)).status).toBe("rejected");
  });
});

test.describe("Attendance holidays", () => {
  test("admin can create a holiday and it appears in the holiday list", async ({
    page,
    request,
    apiURL,
    adminToken,
  }) => {
    test.skip(test.info().project.name !== "admin", "Runs in the admin project");
    const holiday = {
      name: `E2E Company Holiday ${Date.now()}`,
      holiday_date: dateInDays(30),
      is_recurring: false,
    };
    const response = await request.post(`${apiRoot(apiURL)}/api/holidays`, {
      headers: auth(adminToken),
      data: holiday,
    });
    expect(response.status()).toBe(201);
    const created = await json<Holiday>(response);
    expect(created.name).toBe(holiday.name);
    expect(created.holiday_date).toBe(holiday.holiday_date);

    await page.goto("/attendance/holidays");
    await expect(page).toHaveURL(/\/attendance\/holidays$/);
    await expect(page.getByRole("heading", { name: "Holidays" })).toBeVisible();
    await expect(page.getByText(holiday.name, { exact: true })).toBeVisible();
  });

  test("employee can view company holidays", async ({ request, apiURL, employeeToken }) => {
    const response = await request.get(`${apiRoot(apiURL)}/api/holidays`, {
      headers: auth(employeeToken),
    });
    expect(response.status()).toBe(200);
    const holidays = list<Holiday>(await json(response));
    expect(holidays.some((holiday) => holiday.name === "New Year")).toBeTruthy();
  });

  test("a company holiday does not produce a present attendance calculation", async ({
    request,
    apiURL,
    adminToken,
  }) => {
    test.skip(test.info().project.name !== "admin", "Runs in the admin project");
    const holidayDate = dateInDays(31);
    const createResponse = await request.post(`${apiRoot(apiURL)}/api/holidays`, {
      headers: auth(adminToken),
      data: {
        name: `E2E Calculation Holiday ${Date.now()}`,
        holiday_date: holidayDate,
        is_recurring: false,
      },
    });
    expect(createResponse.status()).toBe(201);

    const attendance = await request.get(`${apiRoot(apiURL)}/api/attendance/all`, {
      headers: auth(adminToken),
      params: { from: holidayDate, to: holidayDate, status: "present" },
    });
    expect(attendance.status()).toBe(200);
    expect(list<AttendanceRecord>(await json(attendance))).toHaveLength(0);
  });
});

test.describe("Attendance role-based access", () => {
  test("employee cannot access team or all attendance", async ({
    page,
    request,
    apiURL,
    employeeToken,
  }) => {
    test.skip(test.info().project.name !== "employee", "Runs in the employee project");
    const login = await request.post(`${apiRoot(apiURL)}/auth/login`, {
      data: { email: TEST_USERS.employee.email, password: TEST_PASSWORD },
    });
    expect(login.status()).toBe(200);
    const loginBody = await json<{ access_token: string }>(login);
    expect(loginBody.access_token).toBeTruthy();

    for (const path of ["/api/attendance/team", "/api/attendance/all"]) {
      const response = await request.get(`${apiRoot(apiURL)}${path}`, {
        headers: auth(employeeToken),
      });
      expect(response.status()).toBe(403);
    }

    await page.goto("/attendance/team");
    await expect(page).not.toHaveURL(/\/attendance\/team$/);
    await page.goto("/attendance/all");
    await expect(page).not.toHaveURL(/\/attendance\/all$/);
  });

  test("manager cannot access all attendance", async ({
    page,
    request,
    apiURL,
    managerToken,
  }) => {
    test.skip(test.info().project.name !== "manager", "Runs in the manager project");
    const response = await request.get(`${apiRoot(apiURL)}/api/attendance/all`, {
      headers: auth(managerToken),
    });
    expect(response.status()).toBe(403);
    await page.goto("/attendance/all");
    await expect(page).not.toHaveURL(/\/attendance\/all$/);
  });

  test("an employee cannot approve a correction", async ({
    request,
    apiURL,
    employeeToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Runs in the employee project");
    const record = await ensureEmployeeRecord(request, apiURL, employeeToken);
    expect(record).toBeDefined();
    const correction = await submitCorrection(
      request,
      apiURL,
      employeeToken,
      record!.id,
      `E2E forbidden approval ${Date.now()}`,
      false,
    );
    const response = await request.put(
      `${apiRoot(apiURL)}/api/attendance/corrections/${correction.id}/approve`,
      { headers: auth(employeeToken), data: { comment: "Must be forbidden" } },
    );
    expect(response.status()).toBe(403);
  });
});
