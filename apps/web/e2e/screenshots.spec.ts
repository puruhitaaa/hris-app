import { test } from "./fixtures";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";

const SCREENSHOT_DIR = resolve(process.cwd(), "../../docs/images");

const STATIC_ROUTES = [
  { path: "/login", name: "login" },
  { path: "/", name: "dashboard" },
  { path: "/attendance/my", name: "attendance-my" },
  { path: "/attendance/team", name: "attendance-team" },
  { path: "/attendance/all", name: "attendance-all" },
  { path: "/attendance/corrections", name: "attendance-corrections" },
  { path: "/attendance/holidays", name: "attendance-holidays" },
  { path: "/employees", name: "employees" },
  { path: "/employees/new", name: "employees-new" },
  { path: "/leave/balance", name: "leave-balance" },
  { path: "/leave/requests", name: "leave-requests" },
  { path: "/leave/types", name: "leave-types" },
  { path: "/organization", name: "organization" },
  { path: "/organization/units", name: "organization-units" },
  { path: "/payroll", name: "payroll" },
  { path: "/payroll/movements", name: "payroll-movements" },
  { path: "/payroll/runs/new", name: "payroll-run-new" },
  { path: "/reports/payslips", name: "reports-payslips" },
  { path: "/reports/payroll-summary", name: "reports-payroll-summary" },
  { path: "/reports/payroll-comparison", name: "reports-payroll-comparison" },
  { path: "/roster", name: "roster" },
  { path: "/shifts", name: "shifts" },
  { path: "/shifts/new", name: "shifts-new" },
  { path: "/competencies", name: "competencies" },
  { path: "/competency-matrix", name: "competency-matrix" },
  { path: "/audit-logs", name: "audit-logs" },
  { path: "/users", name: "users" },
  { path: "/users/new", name: "users-new" },
];

// Wait for the router/loader spinner to disappear, then for content to appear
async function waitForLoaded(page: import("@playwright/test").Page): Promise<void> {
  // Spinner = .animate-spin inside the Loader component
  await page.waitForSelector(".animate-spin", { state: "detached", timeout: 15_000 }).catch(() => {});
}

// Pages with data-loading skeletons — wait for skeleton to disappear
const SKELETON_ROUTES = new Set([
  "attendance-my",
  "attendance-team",
  "reports-payslip-detail",
  "roster",
]);

// Pages where skeleton may persist — wait for actual content instead
const CONTENT_ROUTES: Record<string, string> = {};

test.describe("Page screenshots", () => {
  test("capture all pages", async ({ page, adminToken, apiURL }) => {
    test.setTimeout(300_000);
    await mkdir(SCREENSHOT_DIR, { recursive: true });

    // Fetch seeded IDs for parameterized routes
    const headers = { Authorization: `Bearer ${adminToken}` };
    const [empRes, shiftRes, orgUnitRes, payrollRes] = await Promise.all([
      page.request.get(`${apiURL}/api/employees`, { headers }),
      page.request.get(`${apiURL}/api/shift-patterns`, { headers }),
      page.request.get(`${apiURL}/api/org-units`, { headers }),
      page.request.get(`${apiURL}/api/payroll/runs`, { headers }),
    ]);
    const employeeList = await empRes.json() as { id: string }[];
    const shiftList = await shiftRes.json() as { id: string }[];
    const orgUnitList = await orgUnitRes.json() as { id: string }[];
    const payrollList = await payrollRes.json() as { id: string }[];
    const [empId] = employeeList;
    const [shiftId] = shiftList;
    const [orgUnitId] = orgUnitList;
    const [payrollId] = payrollList;

    const dynamicRoutes = [
      { path: `/employees/${empId?.id}`, name: "employee-detail" },
      { path: `/employees/${empId?.id}/edit`, name: "employee-edit" },
      { path: `/shifts/${shiftId?.id}`, name: "shift-detail" },
      { path: `/organization/units/${orgUnitId?.id}`, name: "organization-unit-detail" },
      { path: `/payroll/runs/${payrollId?.id}`, name: "payroll-run-detail" },
      { path: `/reports/payslip/${empId?.id}`, name: "reports-payslip-detail" },
    ];

    const allRoutes = [...STATIC_ROUTES, ...dynamicRoutes];

    // Establish page origin so localStorage is accessible
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await waitForLoaded(page);

    // Save auth state before login page clears it
    const savedStorage = await page.evaluate(() => {
      const items: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) items[key] = localStorage.getItem(key) ?? "";
      }
      return items;
    });

    for (const route of allRoutes) {
      // Login page: temporarily clear auth so _auth.beforeLoad doesn't redirect away
      if (route.name === "login") {
        await page.evaluate(() => localStorage.clear());
        await page.goto(route.path, { waitUntil: "domcontentloaded" });
        await waitForLoaded(page);
        await page.waitForTimeout(1000);
        await page.screenshot({
          path: resolve(SCREENSHOT_DIR, `${route.name}.png`),
          fullPage: true,
        });
        console.log(`Screenshot: ${route.name}.png`);
        // Restore auth for subsequent routes
        await page.evaluate((items) => {
          for (const [key, value] of Object.entries(items)) {
            localStorage.setItem(key, value);
          }
        }, savedStorage);
        continue;
      }

      await page.goto(route.path, { waitUntil: "domcontentloaded" });

      // Wait for router pending component (spinner) to disappear
      await waitForLoaded(page);

      if (CONTENT_ROUTES[route.name]) {
        // Wait for actual content element to appear
        await page.locator(CONTENT_ROUTES[route.name]).waitFor({ timeout: 15_000 });
      } else if (SKELETON_ROUTES.has(route.name)) {
        // Wait for skeleton to appear then disappear (data loaded)
        await page.waitForSelector('[data-slot="skeleton"]', { timeout: 15_000 }).catch(() => {});
        await page.waitForSelector('[data-slot="skeleton"]', { state: "detached", timeout: 15_000 }).catch(() => {});
      }

      await page.waitForTimeout(1000);
      await page.screenshot({
        path: resolve(SCREENSHOT_DIR, `${route.name}.png`),
        fullPage: true,
      });
      console.log(`Screenshot: ${route.name}.png`);
    }
  });
});
