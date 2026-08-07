import type { APIRequestContext, APIResponse } from "@playwright/test";
import { expect, test } from "../fixtures";
import { allocatePayrollPeriod, getSeedData, type SeedData, TEST_PASSWORD, TEST_USERS } from "../seed";

type Role = "admin" | "hr" | "manager" | "employee";
type Tokens = Record<Role, string>;

type AuthResponse = {
	access_token: string;
	user: { id: string; email: string; role: string };
};

type Employee = { id: string; email: string; employee_number: string };

type Attendance = {
	id: string;
	employee_id: string;
	attendance_date: string;
	clock_in: string | null;
	clock_out: string | null;
	hours_worked: number | null;
	overtime_hours: number;
};

type LeaveRequest = {
	id: string;
	employee_id: string;
	days: number;
	status: string;
	start_date: string;
	end_date: string;
};

type LeaveBalance = { leave_type_id: string; balance: number };

type PayrollRun = {
	id: string;
	period_start: string;
	period_end: string;
	status: string;
};

type PayrollItem = {
	employee_id: string;
	base_salary: number;
	overtime_pay: number;
	gross_pay: number;
	other_deductions: number;
	net_pay: number;
};

type Payslip = {
	employee: { id: string };
	earnings: { overtime_pay: number; total: number };
	deductions: { other_deductions: number; total: number };
	net_pay: number;
};

const roles: Role[] = ["admin", "hr", "manager", "employee"];

function auth(token: string) {
	return { headers: { Authorization: `Bearer ${token}` } };
}

function today(): string {
	return new Date().toISOString().slice(0, 10);
}

function uniqueSuffix(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function body<T>(response: APIResponse): Promise<T> {
	return (await response.json()) as T;
}

function expectStatus(response: APIResponse, status: number): void {
	expect(response.status()).toBe(status);
}

async function login(
	request: APIRequestContext,
	apiURL: string,
	email: string,
	password: string
): Promise<AuthResponse> {
	const response = await request.post(`${apiURL}/auth/login`, {
		data: { email, password },
	});
	await expectStatus(response, 200);
	return body<AuthResponse>(response);
}

async function createSalary(
	request: APIRequestContext,
	apiURL: string,
	employeeId: string,
	hrToken: string,
	adminToken: string,
	salary: number
): Promise<void> {
	const movement = await request.post(`${apiURL}/api/movements`, {
		...auth(hrToken),
		data: {
			effective_date: today(),
			employee_id: employeeId,
			movement_type: "salary_adjustment",
			new_value: { base_salary: salary },
			old_value: { base_salary: 0 },
			reason: `Integration salary ${uniqueSuffix()}`,
		},
	});
	await expectStatus(movement, 201);
	const movementBody = await body<{ id: string }>(movement);
	const approval = await request.put(
		`${apiURL}/api/movements/${movementBody.id}/approve`,
		auth(adminToken)
	);
	await expectStatus(approval, 200);
}

async function createPayrollRun(
	request: APIRequestContext,
	apiURL: string,
	hrToken: string,
	start: string,
	end: string
): Promise<PayrollRun> {
	const response = await request.post(`${apiURL}/api/payroll/runs`, {
		...auth(hrToken),
		data: { period_end: end, period_start: start },
	});
	await expectStatus(response, 201);
	const run = await body<PayrollRun>(response);
	// The current API processes during creation. Keep the explicit process call
	// for the draft contract used by the planned asynchronous implementation.
	if (run.status === "draft") {
		const processed = await request.put(
			`${apiURL}/api/payroll/runs/${run.id}/process`,
			auth(hrToken)
		);
		await expectStatus(processed, 200);
		return body<PayrollRun>(processed);
	}
	expect(run.status).toBe("pending_approval");
	return run;
}

let seeded: SeedData;

test.beforeAll(async () => {
	seeded = await getSeedData();
});

test.describe("Cross-module integration flows", () => {
	test("employee onboarding flows through attendance, payroll approval, and payslip", async ({
		request,
		apiURL,
		adminToken,
		hrToken,
	}) => {
		test.skip(
			test.info().project.name !== "admin",
			"Runs once in the admin project"
		);

		let employee: Employee | undefined;
		try {
		const suffix = uniqueSuffix();
		const email = `integration-${suffix}@hris.test`;
		const password = "Integration1234!";
		const registration = await request.post(`${apiURL}/auth/register`, {
			data: { email, password },
		});
		await expectStatus(registration, 201);
		const registered = await body<AuthResponse>(registration);

		const profile = await request.post(`${apiURL}/api/employees`, {
			...auth(adminToken),
			data: {
				email,
				employee_number: `E2E${Date.now().toString().slice(-8)}`,
				first_name: "Integration",
				hire_date: today(),
				last_name: `Employee ${suffix}`,
			},
		});
		await expectStatus(profile, 201);
		employee = await body<Employee>(profile);
		expect(registered.user.role).toBe("employee");

		const employeeAuth = await login(request, apiURL, email, password);
		const clockIn = await request.post(`${apiURL}/api/attendance/clock-in`, {
			...auth(employeeAuth.access_token),
			data: { notes: `Onboarding clock-in ${suffix}` },
		});
		await expectStatus(clockIn, 201);
		const clockOut = await request.post(`${apiURL}/api/attendance/clock-out`, {
			...auth(employeeAuth.access_token),
			data: { notes: `Onboarding clock-out ${suffix}` },
		});
		await expectStatus(clockOut, 200);

		const attendanceResponse = await request.get(
			`${apiURL}/api/attendance/my?from=${today()}&to=${today()}`,
			auth(employeeAuth.access_token)
		);
		await expectStatus(attendanceResponse, 200);
		const attendance = (await body<Attendance[]>(attendanceResponse)).find(
			(record) => record.employee_id === employee!.id
		);
		expect(attendance?.clock_in).toBeTruthy();
		expect(attendance?.clock_out).toBeTruthy();

		await createSalary(request, apiURL, employee!.id, hrToken, adminToken, 5200);
		const period = await allocatePayrollPeriod(request, apiURL, hrToken);
		const run = await createPayrollRun(
			request,
			apiURL,
			hrToken,
			period.start,
			period.end
		);
		const approval = await request.put(
			`${apiURL}/api/payroll/runs/${run.id}/approve`,
			auth(adminToken)
		);
		await expectStatus(approval, 200);
		expect((await body<PayrollRun>(approval)).status).toBe("approved");

		const itemsResponse = await request.get(
			`${apiURL}/api/payroll/runs/${run.id}/items`,
			auth(hrToken)
		);
		await expectStatus(itemsResponse, 200);
		const item = (await body<PayrollItem[]>(itemsResponse)).find(
			(candidate) => candidate.employee_id === employee!.id
		);
		expect(item).toBeDefined();
		expect(item?.gross_pay).toBeCloseTo(
			(item?.base_salary ?? 0) + (item?.overtime_pay ?? 0),
			2
		);
		expect(item?.overtime_pay).toBeCloseTo(
			(attendance?.overtime_hours ?? 0) *
				((item?.base_salary ?? 0) / 173.33) *
				1.5,
			2
		);

		const payslipResponse = await request.get(
			`${apiURL}/api/reports/payslip/${employee.id}/${run.id}`,
			auth(employeeAuth.access_token)
		);
		await expectStatus(payslipResponse, 200);
		const payslip = await body<Payslip>(payslipResponse);
		expect(payslip.employee.id).toBe(employee.id);
		expect(payslip.earnings.overtime_pay).toBeCloseTo(
			item?.overtime_pay ?? 0,
			2
		);
		expect(payslip.earnings.total).toBeCloseTo(item?.gross_pay ?? 0, 2);
		expect(payslip.net_pay).toBeCloseTo(item?.net_pay ?? 0, 2);
		expect(payslip.deductions.total).toBeCloseTo(
			item ? item.gross_pay - item.net_pay : 0,
			2
		);
		} finally {
			if (employee) {
				const response = await request.delete(
					`${apiURL}/api/employees/${employee.id}`,
					{
						...auth(adminToken),
					}
				);
				expect([204, 404]).toContain(response.status());
			}
		}
	});

	test("approved leave is absent from attendance and becomes a payroll deduction", async ({
		request,
		apiURL,
		adminToken,
		hrToken,
		managerToken,
		employeeToken,
	}) => {
		test.skip(
			test.info().project.name !== "admin",
			"Runs once in the admin project"
		);

		const balancesResponse = await request.get(
			`${apiURL}/api/employees/${seeded.employee.employeeId}/leave-balance`,
			auth(employeeToken)
		);
		await expectStatus(balancesResponse, 200);
		const balances = (await body<LeaveBalance[]>(balancesResponse)) ?? [];
		const balanceBefore = balances.find(
			(entry) => entry.leave_type_id === seeded.leaveTypeIds.annual
		);
		expect(balanceBefore?.balance).toBeGreaterThanOrEqual(1);

		await createSalary(
			request,
			apiURL,
			seeded.employee.employeeId,
			hrToken,
			adminToken,
			6000
		);
		// Allocate payroll period first so we can place the leave within it.
		const period = await allocatePayrollPeriod(request, apiURL, hrToken);
		const periodYear = new Date(period.start).getUTCFullYear();

		// Ensure leave balance exists for the year the payroll period falls in.
		// allocatePayrollPeriod pushes dates far into the future; global setup only seeds
		// balances for the current and next year, so we may need to create one here.
		const seedYearBalance = await request.get(
			`${apiURL}/api/employees/${seeded.employee.employeeId}/leave-balance?year=${periodYear}`,
			auth(employeeToken)
		);
		await expectStatus(seedYearBalance, 200);
		const seedYearBalances = (await body<LeaveBalance[]>(seedYearBalance)) ?? [];
		const seedYearBalanceEntry = seedYearBalances.find(
			(entry) => entry.leave_type_id === seeded.leaveTypeIds.annual
		);
		if (!seedYearBalanceEntry || seedYearBalanceEntry.balance < 1) {
			const setRes = await request.post(
				`${apiURL}/api/employees/${seeded.employee.employeeId}/leave-balance`,
				{
					...auth(adminToken),
					data: {
						leave_type_id: seeded.leaveTypeIds.annual,
						year: periodYear,
						balance: 20,
					},
				}
			);
			expect([204, 200]).toContain(setRes.status());
		}

		// Re-read the balance for the actual year we'll use in assertions.
		const periodBalRes = await request.get(
			`${apiURL}/api/employees/${seeded.employee.employeeId}/leave-balance?year=${periodYear}`,
			auth(employeeToken)
		);
		await expectStatus(periodBalRes, 200);
		const periodBalanceBefore = ((await body<LeaveBalance[]>(periodBalRes)) ?? []).find(
			(entry) => entry.leave_type_id === seeded.leaveTypeIds.annual
		);

		const requestsResponse = await request.get(
			`${apiURL}/api/leave-requests`,
			auth(employeeToken)
		);
		await expectStatus(requestsResponse, 200);
		const existing = await body<LeaveRequest[]>(requestsResponse);

		// Cancel any pre-existing leaves for this employee that overlap the allocated
		// period so the payroll deduction assertion is not inflated by stale data.
		const overlapping = existing.filter(
			(l) =>
				l.start_date <= period.end &&
				l.end_date >= period.start &&
				l.status !== "cancelled"
		);
		for (const l of overlapping) {
			await request.put(
				`${apiURL}/api/leave-requests/${l.id}/cancel`,
				...auth(employeeToken)
			);
		}

		// Pick a day inside the payroll period that does not collide with remaining leave.
		const periodDays = Math.round(
			(Date.parse(period.end) - Date.parse(period.start)) / 86_400_000
		);
		const leaveStartOffset = Array.from(
			{ length: periodDays },
			(_, index) => index
		).find((offset) => {
			const candidate = new Date(Date.parse(period.start) + offset * 86_400_000)
				.toISOString()
				.slice(0, 10);
			return !existing.some(
				(leave) => leave.start_date <= candidate && leave.end_date >= candidate
			);
		});
		expect(leaveStartOffset).toBeDefined();
		const leaveStart = new Date(
			Date.parse(period.start) + (leaveStartOffset ?? 0) * 86_400_000
		)
			.toISOString()
			.slice(0, 10);
		const leaveEnd = leaveStart;

		const leaveResponse = await request.post(`${apiURL}/api/leave-requests`, {
			...auth(employeeToken),
			data: {
				end_date: leaveEnd,
				leave_type_id: seeded.leaveTypeIds.annual,
				reason: `Integration leave ${uniqueSuffix()}`,
				start_date: leaveStart,
			},
		});
		await expectStatus(leaveResponse, 201);
		const leave = await body<LeaveRequest>(leaveResponse);
		const approval = await request.put(
			`${apiURL}/api/leave-requests/${leave.id}/approve`,
			auth(managerToken)
		);
		await expectStatus(approval, 200);
		expect((await body<LeaveRequest>(approval)).status).toBe("approved");

		const balancesAfterResponse = await request.get(
			`${apiURL}/api/employees/${seeded.employee.employeeId}/leave-balance?year=${periodYear}`,
			auth(employeeToken)
		);
		await expectStatus(balancesAfterResponse, 200);
		const balanceAfter = (
			(await body<LeaveBalance[]>(balancesAfterResponse)) ?? []
		).find((entry) => entry.leave_type_id === seeded.leaveTypeIds.annual);
		expect(balanceAfter?.balance).toBeCloseTo(
			(periodBalanceBefore?.balance ?? 0) - leave.days,
			2
		);

		const attendanceResponse = await request.get(
			`${apiURL}/api/attendance/my?from=${leaveStart}&to=${leaveEnd}`,
			auth(employeeToken)
		);
		await expectStatus(attendanceResponse, 200);
		const leaveAttendance = await body<Attendance[]>(attendanceResponse);
		expect(
			leaveAttendance.some(
				(record) => record.attendance_date === leaveStart && record.clock_in
			)
		).toBeFalsy();

		const run = await createPayrollRun(
			request,
			apiURL,
			hrToken,
			period.start,
			period.end
		);
		const itemsResponse = await request.get(
			`${apiURL}/api/payroll/runs/${run.id}/items`,
			auth(hrToken)
		);
		await expectStatus(itemsResponse, 200);
		const item = (await body<PayrollItem[]>(itemsResponse)).find(
			(candidate) => candidate.employee_id === seeded.employee.employeeId
		);
		expect(item).toBeDefined();
		expect(item?.other_deductions).toBeCloseTo(
			leave.days * ((item?.base_salary ?? 0) / 26),
			2
		);
		expect(item?.net_pay).toBeLessThan(item?.gross_pay ?? 0);
	});
});

test.describe("Role-based access matrix", () => {
	test("key module endpoints allow only their documented roles", async ({
		request,
		apiURL,
		seedData,
		adminToken,
		hrToken,
	}) => {
		test.skip(
			test.info().project.name !== "admin",
			"Runs once in the admin project"
		);

		const tokens: Tokens = {
			admin: adminToken,
			employee: (
				await login(request, apiURL, TEST_USERS.employee.email, TEST_PASSWORD)
			).access_token,
			hr: hrToken,
			manager: (
				await login(request, apiURL, TEST_USERS.manager.email, TEST_PASSWORD)
			).access_token,
		};
		const period = await allocatePayrollPeriod(request, apiURL, hrToken);
		const run = await createPayrollRun(
			request,
			apiURL,
			hrToken,
			period.start,
			period.end
		);
		const matrix: Array<{ name: string; path: string; allowed: Role[] }> = [
			{
				allowed: ["admin", "hr"],
				name: "employee list",
				path: "/api/employees",
			},
			{
				allowed: roles,
				name: "organization detail",
				path: `/api/org-units/${seedData.orgUnitId}`,
			},
			{
				allowed: ["admin", "hr", "manager"],
				name: "organization members",
				path: `/api/org-units/${seedData.orgUnitId}/members`,
			},
			{
				allowed: ["admin", "hr", "employee"],
				name: "leave balance",
				path: `/api/employees/${seedData.employee.employeeId}/leave-balance`,
			},
			{ allowed: roles, name: "leave types", path: "/api/leave-types" },
			{ allowed: roles, name: "leave requests", path: "/api/leave-requests" },
			{
				allowed: ["employee"],
				name: "my attendance",
				path: `/api/attendance/my?from=${today()}&to=${today()}`,
			},
			{
				allowed: ["manager"],
				name: "team attendance",
				path: `/api/attendance/team?from=${today()}&to=${today()}`,
			},
			{
				allowed: ["admin", "hr"],
				name: "all attendance",
				path: `/api/attendance/all?from=${today()}&to=${today()}`,
			},
			{ allowed: roles, name: "holidays", path: "/api/holidays" },
			{
				allowed: ["admin", "hr"],
				name: "payroll runs",
				path: "/api/payroll/runs",
			},
			{
				allowed: ["admin", "hr"],
				name: "payroll items",
				path: `/api/payroll/runs/${run.id}/items`,
			},
			{
				allowed: ["admin", "hr"],
				name: "payslips",
				path: `/api/reports/payslips/${run.id}`,
			},
			{
				allowed: ["admin", "hr", "manager"],
				name: "payroll summary",
				path: `/api/reports/payroll-summary?period=${run.id}`,
			},
			{ allowed: ["admin"], name: "users", path: "/api/users" },
		];

		for (const endpoint of matrix) {
			for (const role of roles) {
				const response = await request.get(
					`${apiURL}${endpoint.path}`,
					auth(tokens[role])
				);
				expect(response.status(), `${endpoint.name} as ${role}`).toBe(
					endpoint.allowed.includes(role) ? 200 : 403
				);
			}
		}
	});
});

test.describe("PRD edge-case coverage", () => {
	test("auto-closes an attendance record with a missing clock-out at shift end", async () => {
		test.fixme(true, "The API has no auto-close scheduler or test clock for shift-end processing yet");
	});

	test("payroll with no attendance still produces items and the approved run cannot be modified", async ({
		request,
		apiURL,
		adminToken,
		hrToken,
	}) => {
		test.skip(
			test.info().project.name !== "admin",
			"Runs once in the admin project"
		);

		const period = await allocatePayrollPeriod(request, apiURL, hrToken);
		const run = await createPayrollRun(
			request,
			apiURL,
			hrToken,
			period.start,
			period.end
		);
		const items = await request.get(
			`${apiURL}/api/payroll/runs/${run.id}/items`,
			auth(hrToken)
		);
		await expectStatus(items, 200);
		expect((await body<PayrollItem[]>(items)).length).toBeGreaterThan(0);
		const approval = await request.put(
			`${apiURL}/api/payroll/runs/${run.id}/approve`,
			auth(adminToken)
		);
		await expectStatus(approval, 200);
		const modify = await request.put(
			`${apiURL}/api/payroll/runs/${run.id}/process`,
			auth(hrToken)
		);
		expect([400, 409]).toContain(modify.status());
	});
});
