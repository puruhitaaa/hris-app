import { test, expect } from "../fixtures";
import { getSeedData, TEST_USERS, TEST_PASSWORD, DEFAULT_API_URL } from "../seed";
import type { APIRequestContext, Page } from "@playwright/test";

type TestRole = keyof typeof TEST_USERS;

async function clearBrowserAuth(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
}

async function loginAs(page: Page, role: TestRole) {
  await clearBrowserAuth(page);
  await page.goto("/login");
  await page.locator("#email").fill(TEST_USERS[role].email);
  await page.locator("#password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL("**/");
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function updateRole(
  request: APIRequestContext,
  apiURL: string,
  token: string,
  userId: string,
  role: string,
) {
  const response = await request.put(`${apiURL}/api/users/${userId}/role`, {
    headers: authHeaders(token),
    data: { role },
  });
  expect(response.ok()).toBeTruthy();
}

async function updateStatus(
  request: APIRequestContext,
  apiURL: string,
  token: string,
  userId: string,
  isActive: boolean,
) {
  const response = await request.put(`${apiURL}/api/users/${userId}/status`, {
    headers: authHeaders(token),
    data: { is_active: isActive },
  });
  expect(response.ok()).toBeTruthy();
}

test.describe("Login flow", () => {
  test.beforeEach(async ({ page }) => {
    await clearBrowserAuth(page);
    await page.goto("/login");
  });

  test("admin can sign in and is redirected to the dashboard", async ({ page }) => {
    await page.locator("#email").fill(TEST_USERS.admin.email);
    await page.locator("#password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/");
    await expect(page).toHaveURL(/\/$/);
  });

  test("employee can sign in and is redirected to the dashboard", async ({ page }) => {
    await page.locator("#email").fill(TEST_USERS.employee.email);
    await page.locator("#password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/");
    await expect(page).toHaveURL(/\/$/);
  });

  test("invalid password shows an error toast", async ({ page }) => {
    await page.locator("#email").fill(TEST_USERS.admin.email);
    await page.locator("#password").fill("WrongPassword123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.locator("[data-sonner-toast]")).toBeVisible();
  });

  test("non-existent email shows an error toast", async ({ page }) => {
    await page.locator("#email").fill("missing-user@hris.test");
    await page.locator("#password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.locator("[data-sonner-toast]")).toBeVisible();
  });

  test("empty login fields are rejected by form validation", async ({ page }) => {
    await page.getByRole("button", { name: "Sign In" }).click();
    const emailMessage = await page.locator("#email").evaluate((input) =>
      (input as HTMLInputElement).validationMessage,
    );
    const passwordMessage = await page.locator("#password").evaluate((input) =>
      (input as HTMLInputElement).validationMessage,
    );
    expect(emailMessage).not.toBe("");
    expect(passwordMessage).not.toBe("");
  });

  test("login stores the authenticated user's role in localStorage", async ({ page }) => {
    await page.locator("#email").fill(TEST_USERS.hr.email);
    await page.locator("#password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/");
    const storedUser = await page.evaluate(() => {
      const value = localStorage.getItem("hris_user");
      return value ? (JSON.parse(value) as { role?: string }) : null;
    });
    expect(storedUser?.role).toBe("hr");
  });
});

test.describe("Authentication guards and role access", () => {
  test.beforeEach(async ({ page }) => {
    await clearBrowserAuth(page);
  });

  test("employee is redirected away from the users page", async ({ page }) => {
    await loginAs(page, "employee");
    await page.goto("/users");
    await expect(page).toHaveURL(/\/$/);
  });

  test("manager is redirected away from the users page", async ({ page }) => {
    await loginAs(page, "manager");
    await page.goto("/users");
    await expect(page).toHaveURL(/\/$/);
  });

  test("HR is redirected from the admin-only user creation page", async ({ page }) => {
    await loginAs(page, "hr");
    await page.goto("/users/new");
    await expect(page).toHaveURL(/\/$/);
  });

  test("unauthenticated users are redirected from the dashboard to login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("unauthenticated users are redirected from employees to login", async ({ page }) => {
    await page.goto("/employees");
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("Admin user management", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Admin user management runs in the admin project");
    await loginAs(page, "admin");
    await page.goto("/users");
  });

  test("admin can view the users page", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
  });

  test("admin can see all four seeded users", async ({ page }) => {
    const searchInput = page.getByPlaceholder("Search...");
    for (const role of Object.keys(TEST_USERS) as TestRole[]) {
      await searchInput.fill(TEST_USERS[role].email);
      await expect(page.getByRole("table").getByText(TEST_USERS[role].email, { exact: true })).toBeVisible();
    }
    await searchInput.fill("");
  });

  test("admin can change and restore a user's role", async ({ page, request, apiURL, seedData }) => {
    await updateRole(request, apiURL, seedData.admin.token, seedData.employee.userId, "employee");
    await page.getByPlaceholder("Search...").fill(TEST_USERS.employee.email);
    const row = page.getByRole("row").filter({ hasText: TEST_USERS.employee.email });
    try {
      await row.getByRole("combobox").click();
      await page.getByRole("option", { name: /manager/i }).click();
      await expect(row.getByRole("combobox")).toHaveText(/manager/i);
    } finally {
      await updateRole(request, apiURL, seedData.admin.token, seedData.employee.userId, "employee");
    }
  });

  test("admin can deactivate a user after confirming the dialog", async ({ page, request, apiURL, seedData }) => {
    await updateStatus(request, apiURL, seedData.admin.token, seedData.employee.userId, true);
    await page.reload();
    await page.getByPlaceholder("Search...").fill(TEST_USERS.employee.email);
    const row = page.getByRole("row").filter({ hasText: TEST_USERS.employee.email });
    try {
      await row.getByTitle("Deactivate").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByRole("dialog")).toContainText("Deactivate User");
      await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
      await expect(row.getByText("inactive", { exact: true })).toBeVisible();
    } finally {
      await updateStatus(request, apiURL, seedData.admin.token, seedData.employee.userId, true);
    }
  });

  test("admin can reactivate a deactivated user", async ({ page, request, apiURL, seedData }) => {
    await updateStatus(request, apiURL, seedData.admin.token, seedData.employee.userId, false);
    await page.reload();
    await page.getByPlaceholder("Search...").fill(TEST_USERS.employee.email);
    const row = page.getByRole("row").filter({ hasText: TEST_USERS.employee.email });
    try {
      await expect(row.getByText("inactive", { exact: true })).toBeVisible();
      await row.getByTitle("Activate").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Activate" }).click();
      await expect(row.getByText("active", { exact: true })).toBeVisible();
    } finally {
      await updateStatus(request, apiURL, seedData.admin.token, seedData.employee.userId, true);
    }
  });

  test("non-admin cannot access the users page", async ({ page }) => {
    await loginAs(page, "hr");
    await page.goto("/users");
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("Password management", () => {
  test.beforeEach(async ({ page }) => {
    await clearBrowserAuth(page);
  });

  test("admin can reset a user's password through the API", async ({ request, apiURL, adminToken, seedData }) => {
    const persistedSeed = await getSeedData();
    const userId = persistedSeed.employee.userId;
    const temporaryPassword = "ResetForE2E123!";
    try {
      const reset = await request.post(`${apiURL || DEFAULT_API_URL}/api/users/${userId}/reset-password`, {
        headers: authHeaders(adminToken),
        data: { password: temporaryPassword },
      });
      expect(reset).toBeTruthy();
      expect(reset.ok()).toBeTruthy();
      const login = await request.post(`${apiURL}/auth/login`, {
        data: { email: TEST_USERS.employee.email, password: temporaryPassword },
      });
      expect(login.ok()).toBeTruthy();
    } finally {
      const restore = await request.post(`${apiURL}/api/users/${seedData.employee.userId}/reset-password`, {
        headers: authHeaders(adminToken),
        data: { password: TEST_PASSWORD },
      });
      expect(restore.ok()).toBeTruthy();
    }
  });

  test("user can change their own password through the password API", async ({ request, apiURL, employeeToken, adminToken, seedData }) => {
    const temporaryPassword = "ChangedForE2E123!";
    try {
      const changed = await request.put(`${apiURL}/api/users/me/password`, {
        headers: authHeaders(employeeToken),
        data: { old_password: TEST_PASSWORD, new_password: temporaryPassword },
      });
      expect(changed).toBeTruthy();
      expect(changed.status()).toBe(204);
      const login = await request.post(`${apiURL}/auth/login`, {
        data: { email: TEST_USERS.employee.email, password: temporaryPassword },
      });
      expect(login.ok()).toBeTruthy();
    } finally {
      const restore = await request.post(`${apiURL}/api/users/${seedData.employee.userId}/reset-password`, {
        headers: authHeaders(adminToken),
        data: { password: TEST_PASSWORD },
      });
      expect(restore.ok()).toBeTruthy();
    }
  });

  test.skip("user can change their own password via the UI when the password form is exposed", async ({ page }) => {
    await loginAs(page, "employee");
    await page.getByLabel("Current password").fill(TEST_PASSWORD);
    await page.getByLabel("New password").fill("ChangedForE2E123!");
    await page.getByRole("button", { name: /change password/i }).click();
  });
});

test.describe("Token refresh", () => {
  test.fixme("app refreshes the access token and retries an expired API request", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "admin", "Token refresh uses admin-only users page");
    await loginAs(page, "admin");
    let injectedUnauthorized = false;
    let refreshRequests = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/auth/refresh")) refreshRequests += 1;
    });
    await page.route(`${DEFAULT_API_URL}/api/users**`, async (route) => {
      if (!injectedUnauthorized && route.request().method() === "GET") {
        injectedUnauthorized = true;
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          headers: {
            "Access-Control-Allow-Origin": "http://localhost:3001",
            "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type",
          },
          body: JSON.stringify({ error: "token expired" }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/users");
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
    expect(injectedUnauthorized).toBeTruthy();
    expect(refreshRequests).toBeGreaterThan(0);
  });
});
