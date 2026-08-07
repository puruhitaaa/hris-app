import { test, expect } from "../fixtures";
import { getSeedData, TEST_USERS, TEST_PASSWORD, DEFAULT_API_URL } from "../seed";
import type { APIRequestContext, APIResponse } from "@playwright/test";

type Employee = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  employee_number: string;
  status: string;
};

type OrgUnit = {
  id: string;
  name: string;
  code?: string | null;
  manager_id?: string | null;
};

type ShiftPattern = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
};

type CompetencyCategory = { id: string; name: string };
type Competency = { id: string; category_id: string; name: string };

function baseURL(apiURL: string): string {
  return apiURL.trim() || DEFAULT_API_URL;
}

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

async function body<T>(response: APIResponse): Promise<T> {
  return (await response.json()) as T;
}

function unique(label: string): string {
  return `${label}${Date.now().toString().slice(-6)}${Math.random().toString(36).slice(2, 5)}`;
}

function relativeHireDate(): string {
  return new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
}

async function createEmployee(
  request: APIRequestContext,
  apiURL: string,
  adminToken: string,
  label: string,
): Promise<Employee> {
  const email = `${unique(label)}@hris.test`;
  const userResponse = await request.post(`${baseURL(apiURL)}/api/users`, {
    headers: auth(adminToken),
    data: { email, password: TEST_PASSWORD, role: "employee" },
  });
  expect(userResponse.status()).toBe(201);

  const employeeResponse = await request.post(`${baseURL(apiURL)}/api/employees`, {
    headers: auth(adminToken),
    data: {
      first_name: "E2E",
      last_name: label,
      email,
      hire_date: relativeHireDate(),
      employee_number: unique("E2E"),
    },
  });
  expect(employeeResponse.status()).toBe(201);
  return body<Employee>(employeeResponse);
}

async function deactivateEmployee(
  request: APIRequestContext,
  apiURL: string,
  token: string,
  employeeId: string,
): Promise<void> {
  const response = await request.delete(`${baseURL(apiURL)}/api/employees/${employeeId}`, {
    headers: auth(token),
  });
  expect([204, 404]).toContain(response.status());
}

test.beforeAll(async () => {
  const persistedSeed = await getSeedData();
  expect(persistedSeed.admin.employeeId).toBeTruthy();
});

test.describe("Employee CRUD", () => {
  test("admin can list, create, view, edit, and deactivate employees through the API", async ({
    request,
    apiURL,
    adminToken,
    seedData,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin API coverage once");

    const listResponse = await request.get(`${baseURL(apiURL)}/api/employees?search=${encodeURIComponent(TEST_USERS.employee.email)}`, {
      headers: auth(adminToken),
    });
    expect(listResponse.status()).toBe(200);
    const employees = await body<Employee[]>(listResponse);
    expect(employees.some((employee) => employee.id === seedData.employee.employeeId)).toBe(true);

    const employee = await createEmployee(request, apiURL, adminToken, "crud");
    try {
      const detailResponse = await request.get(`${baseURL(apiURL)}/api/employees/${employee.id}`, {
        headers: auth(adminToken),
      });
      expect(detailResponse.status()).toBe(200);
      expect((await body<Employee>(detailResponse)).email).toBe(employee.email);

      const updateResponse = await request.put(`${baseURL(apiURL)}/api/employees/${employee.id}`, {
        headers: auth(adminToken),
        data: {
          first_name: "Updated",
          last_name: employee.last_name,
          email: employee.email,
          hire_date: relativeHireDate(),
          employee_number: employee.employee_number,
        },
      });
      expect(updateResponse.status()).toBe(200);
      expect((await body<Employee>(updateResponse)).first_name).toBe("Updated");
    } finally {
      const deleteResponse = await request.delete(`${baseURL(apiURL)}/api/employees/${employee.id}`, {
        headers: auth(adminToken),
      });
      expect(deleteResponse.status()).toBe(204);
    }

    const deactivated = await request.get(`${baseURL(apiURL)}/api/employees/${employee.id}`, {
      headers: auth(adminToken),
    });
    expect(deactivated.status()).toBe(200);
    expect((await body<Employee>(deactivated)).status).toBe("terminated");
  });

  test("creating an employee with a duplicate email returns an error", async ({
    request,
    apiURL,
    adminToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin API coverage once");
    const employee = await createEmployee(request, apiURL, adminToken, "duplicate");
    try {
      const response = await request.post(`${baseURL(apiURL)}/api/employees`, {
        headers: auth(adminToken),
        data: {
          first_name: "Duplicate",
          last_name: "Email",
          email: employee.email,
          hire_date: relativeHireDate(),
        },
      });
      expect(response.status()).toBe(400);
    } finally {
      await deactivateEmployee(request, apiURL, adminToken, employee.id);
    }
  });

  test("creating an employee without required fields returns a validation error", async ({
    request,
    apiURL,
    adminToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin API coverage once");
    const response = await request.post(`${baseURL(apiURL)}/api/employees`, {
      headers: auth(adminToken),
      data: {},
    });
    expect(response.status()).toBe(400);
  });

  test("admin can create and edit an employee from the browser", async ({
    page,
    request,
    apiURL,
    adminToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin UI coverage once");
    const email = `${unique("browser-employee")}@hris.test`;
    const userResponse = await request.post(`${baseURL(apiURL)}/api/users`, {
      headers: auth(adminToken),
      data: { email, password: TEST_PASSWORD, role: "employee" },
    });
    expect(userResponse.status()).toBe(201);

    await page.goto("/employees/new");
    await page.locator("#first_name").fill("Browser");
    await page.locator("#last_name").fill("Employee");
    await page.locator("#email").fill(email);
    await page.locator("#hire_date").fill(relativeHireDate());
    await page.getByRole("button", { name: "Create Employee" }).click();
    await expect(page).toHaveURL(/\/employees$/);
    await expect(page.getByText(email)).toBeVisible();

    const listResponse = await request.get(`${baseURL(apiURL)}/api/employees?search=${encodeURIComponent(email)}`, {
      headers: auth(adminToken),
    });
    expect(listResponse.status()).toBe(200);
    const created = (await body<Employee[]>(listResponse))[0];
    expect(created?.id).toBeTruthy();

    try {
      await page.goto(`/employees/${created!.id}`);
      await expect(page.getByRole("heading", { name: "Browser Employee" })).toBeVisible();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await page.locator("#phone").fill("+1 555 0100");
      await page.getByRole("button", { name: "Save Changes" }).click();
      await expect(page).toHaveURL(new RegExp(`/employees/${created!.id}$`));
      await expect(page.getByText("+1 555 0100")).toBeVisible();
    } finally {
      await deactivateEmployee(request, apiURL, adminToken, created!.id);
    }
  });

  test("duplicate email is shown as an error in the employee form", async ({
    page,
    request,
    apiURL,
    adminToken,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin UI coverage once");
    const employee = await createEmployee(request, apiURL, adminToken, "browser-duplicate");
    try {
      await page.goto("/employees/new");
      await page.locator("#first_name").fill("Duplicate");
      await page.locator("#last_name").fill("Email");
      await page.locator("#email").fill(employee.email);
      await page.locator("#hire_date").fill(relativeHireDate());
      await page.getByRole("button", { name: "Create Employee" }).click();
      await expect(page.getByText("Bad Request")).toBeVisible();
    } finally {
      await deactivateEmployee(request, apiURL, adminToken, employee.id);
    }
  });

  test("missing required employee fields are blocked by browser validation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin UI coverage once");
    await page.goto("/employees/new");
    await page.getByRole("button", { name: "Create Employee" }).click();
    await expect(page.locator("#first_name")).toHaveJSProperty("validity.valid", false);
    await expect(page).toHaveURL(/\/employees\/new$/);
  });

  test("HR can list and view employees", async ({ request, apiURL, hrToken, seedData }, testInfo) => {
    test.skip(testInfo.project.name !== "hr", "Run HR API coverage once");
    const listResponse = await request.get(`${baseURL(apiURL)}/api/employees`, {
      headers: auth(hrToken),
    });
    expect(listResponse.status()).toBe(200);
    expect((await body<Employee[]>(listResponse)).length).toBeGreaterThan(0);

    const detailResponse = await request.get(`${baseURL(apiURL)}/api/employees/${seedData.employee.employeeId}`, {
      headers: auth(hrToken),
    });
    expect(detailResponse.status()).toBe(200);
  });

  test("employee can view only their own profile", async ({ request, apiURL, employeeToken, seedData }, testInfo) => {
    test.skip(testInfo.project.name !== "employee", "Run employee API coverage once");
    const ownResponse = await request.get(`${baseURL(apiURL)}/api/employees/${seedData.employee.employeeId}`, {
      headers: auth(employeeToken),
    });
    expect(ownResponse.status()).toBe(200);

    const otherResponse = await request.get(`${baseURL(apiURL)}/api/employees/${seedData.admin.employeeId}`, {
      headers: auth(employeeToken),
    });
    expect(otherResponse.status()).toBe(403);
  });

  test("admin employee list is visible in the browser", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin UI coverage once");
    await page.goto("/employees");
    await expect(page.getByRole("heading", { name: "Employees" })).toBeVisible();
    await expect(page.getByRole("cell", { name: TEST_USERS.admin.email, exact: true })).toBeVisible();
  });
});

test.describe("Organization structure", () => {
  test("admin can create, list, update, assign a manager, and view unit members", async ({
    request,
    apiURL,
    adminToken,
    seedData,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin API coverage once");
    const name = unique("E2E Unit");
    const code = unique("E2E").slice(0, 12).toUpperCase();
    const createResponse = await request.post(`${baseURL(apiURL)}/api/org-units`, {
      headers: auth(adminToken),
      data: { name, code },
    });
    expect(createResponse.status()).toBe(201);
    const created = await body<OrgUnit>(createResponse);

    try {
      const listResponse = await request.get(`${baseURL(apiURL)}/api/org-units`, {
        headers: auth(adminToken),
      });
      expect(listResponse.status()).toBe(200);
      expect((await body<OrgUnit[]>(listResponse)).some((unit) => unit.id === created.id)).toBe(true);

      const updateResponse = await request.put(`${baseURL(apiURL)}/api/org-units/${created.id}`, {
        headers: auth(adminToken),
        data: { name: `${name} Updated`, code, manager_id: seedData.manager.employeeId },
      });
      expect(updateResponse.status()).toBe(200);
      const updated = await body<OrgUnit>(updateResponse);
      expect(updated.name).toBe(`${name} Updated`);
      expect(updated.manager_id).toBe(seedData.manager.employeeId);

      const membersResponse = await request.get(`${baseURL(apiURL)}/api/org-units/${created.id}/members`, {
        headers: auth(adminToken),
      });
      expect(membersResponse.status()).toBe(200);
      expect(Array.isArray(await body<unknown[]>(membersResponse))).toBe(true);
    } finally {
      const deleteResponse = await request.delete(`${baseURL(apiURL)}/api/org-units/${created.id}`, {
        headers: auth(adminToken),
      });
      expect(deleteResponse.status()).toBe(204);
    }
  });

  test("non-admin users cannot create organization units", async ({ request, apiURL, hrToken }, testInfo) => {
    test.skip(testInfo.project.name !== "hr", "Run authorization coverage once");
    const response = await request.post(`${baseURL(apiURL)}/api/org-units`, {
      headers: auth(hrToken),
      data: { name: unique("Forbidden Unit"), code: unique("NO") },
    });
    expect(response.status()).toBe(403);
  });

  test("admin can create an organization unit from the browser", async ({ page, request, apiURL, adminToken }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin UI coverage once");
    const name = unique("Browser Unit");
    const code = unique("BU").slice(0, 10).toUpperCase();
    await page.goto("/organization/units");
    await page.getByRole("button", { name: "Add Unit" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.locator("#unit-name").fill(name);
    await page.locator("#unit-code").fill(code);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(name)).toBeVisible();

    const listResponse = await request.get(`${baseURL(apiURL)}/api/org-units`, {
      headers: auth(adminToken),
    });
    const created = (await body<OrgUnit[]>(listResponse)).find((unit) => unit.code === code);
    expect(created?.id).toBeTruthy();
    if (created) {
      const deleteResponse = await request.delete(`${baseURL(apiURL)}/api/org-units/${created.id}`, {
        headers: auth(adminToken),
      });
      expect(deleteResponse.status()).toBe(204);
    }
  });
});

test.describe("Shift management", () => {
  test("admin can create and update a shift pattern", async ({ request, apiURL, adminToken }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin API coverage once");
    const name = unique("E2E Shift");
    const createResponse = await request.post(`${baseURL(apiURL)}/api/shift-patterns`, {
      headers: auth(adminToken),
      data: { name, start_time: "07:00", end_time: "15:00", is_active: true },
    });
    expect(createResponse.status()).toBe(201);
    const created = await body<ShiftPattern>(createResponse);

    const listResponse = await request.get(`${baseURL(apiURL)}/api/shift-patterns`, {
      headers: auth(adminToken),
    });
    expect(listResponse.status()).toBe(200);
    expect((await body<ShiftPattern[]>(listResponse)).some((pattern) => pattern.id === created.id)).toBe(true);

    const updateResponse = await request.put(`${baseURL(apiURL)}/api/shift-patterns/${created.id}`, {
      headers: auth(adminToken),
      data: {
        name: `${name} Updated`,
        start_time: "0000-01-01T07:30:00Z",
        end_time: "0000-01-01T15:30:00Z",
        is_active: true,
      },
    });
    expect(updateResponse.status()).toBe(200);
    expect((await body<ShiftPattern>(updateResponse)).name).toBe(`${name} Updated`);
  });

  test("admin can assign a shift, employee can view it, and manager can view the roster", async ({
    request,
    apiURL,
    adminToken,
    employeeToken,
    managerToken,
    seedData,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run shift API coverage once");
    const rosterDate = new Date().toISOString().split("T")[0] + "T00:00:00Z";
    const rosterDay = rosterDate.split("T")[0];
    const assignmentResponse = await request.post(`${baseURL(apiURL)}/api/employees/${seedData.employee.employeeId}/shift`, {
      headers: auth(adminToken),
      data: { shift_pattern_id: seedData.shiftPatternId, effective_date: rosterDate },
    });
    expect(assignmentResponse.status()).toBe(201);
    expect((await body<{ shift_pattern_id: string }>(assignmentResponse)).shift_pattern_id).toBe(seedData.shiftPatternId);

    const ownResponse = await request.get(`${baseURL(apiURL)}/api/employees/${seedData.employee.employeeId}/shift`, {
      headers: auth(employeeToken),
    });
    expect(ownResponse.status()).toBe(200);

    const rosterResponse = await request.post(`${baseURL(apiURL)}/api/shift-roster`, {
      headers: auth(adminToken),
      data: {
        employee_id: seedData.employee.employeeId,
        shift_pattern_id: seedData.shiftPatternId,
        date: rosterDate,
      },
    });
    expect(rosterResponse.status()).toBe(200);

    const managerRoster = await request.get(`${baseURL(apiURL)}/api/shift-roster?start_date=${rosterDay}&end_date=${rosterDay}`, {
      headers: auth(managerToken),
    });
    expect(managerRoster.status()).toBe(200);
    expect((await body<Array<{ employee_id: string }>>(managerRoster)).some((entry) => entry.employee_id === seedData.employee.employeeId)).toBe(true);
  });

  test("admin can create a shift pattern from the browser", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin UI coverage once");
    const name = unique("Browser Shift");
    await page.goto("/shifts/new");
    await page.locator("#name").fill(name);
    await page.locator("#start_time").fill("08:00");
    await page.locator("#end_time").fill("16:00");
    await page.getByRole("button", { name: "Create Pattern" }).click();
    await expect(page).toHaveURL(/\/shifts$/);
    await expect(page.getByText(name)).toBeVisible();
  });
});

test.describe("Competency management", () => {
  test("admin can create a category and competency", async ({ request, apiURL, adminToken }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run admin API coverage once");
    const categoryResponse = await request.post(`${baseURL(apiURL)}/api/competency-categories`, {
      headers: auth(adminToken),
      data: { name: unique("E2E Category") },
    });
    expect(categoryResponse.status()).toBe(201);
    const category = await body<CompetencyCategory>(categoryResponse);

    const competencyResponse = await request.post(`${baseURL(apiURL)}/api/competencies`, {
      headers: auth(adminToken),
      data: { category_id: category.id, name: unique("E2E Competency") },
    });
    expect(competencyResponse.status()).toBe(201);
    expect((await body<Competency>(competencyResponse)).category_id).toBe(category.id);
  });

  test("manager can assess competency, HR can view the matrix, and employee can view own competencies", async ({
    request,
    apiURL,
    adminToken,
    managerToken,
    hrToken,
    employeeToken,
    seedData,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run competency API coverage once");
    const categoryResponse = await request.post(`${baseURL(apiURL)}/api/competency-categories`, {
      headers: auth(adminToken),
      data: { name: unique("Assessment Category") },
    });
    expect(categoryResponse.status()).toBe(201);
    const category = await body<CompetencyCategory>(categoryResponse);

    const competencyResponse = await request.post(`${baseURL(apiURL)}/api/competencies`, {
      headers: auth(adminToken),
      data: { category_id: category.id, name: unique("Assessment Competency") },
    });
    expect(competencyResponse.status()).toBe(201);
    const competency = await body<Competency>(competencyResponse);

    const assessResponse = await request.put(`${baseURL(apiURL)}/api/employees/${seedData.employee.employeeId}/competencies`, {
      headers: auth(managerToken),
      data: { competency_id: competency.id, current_level: 3 },
    });
    expect(assessResponse.status()).toBe(200);
    expect((await body<{ current_level: number }>(assessResponse)).current_level).toBe(3);

    const employeeResponse = await request.get(`${baseURL(apiURL)}/api/employees/${seedData.employee.employeeId}/competencies`, {
      headers: auth(employeeToken),
    });
    expect(employeeResponse.status()).toBe(200);
    expect((await body<Array<{ competency_id: string; current_level: number }>>(employeeResponse)).some((item) => item.competency_id === competency.id && item.current_level === 3)).toBe(true);

    const matrixResponse = await request.get(`${baseURL(apiURL)}/api/competency-matrix`, {
      headers: auth(hrToken),
    });
    expect(matrixResponse.status()).toBe(200);
    expect((await body<Array<{ employee_id: string }>>(matrixResponse)).some((row) => row.employee_id === seedData.employee.employeeId)).toBe(true);
  });

  test("competencies page is visible to an authenticated user", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Run competency UI smoke coverage once");
    await page.goto("/competencies");
    await expect(page.getByRole("heading", { name: "Competencies" })).toBeVisible();
  });
});
