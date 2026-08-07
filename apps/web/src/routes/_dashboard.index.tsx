import { createFileRoute, Link } from "@tanstack/react-router";
import * as React from "react";
import {
  ArrowRight,
  CalendarCheck,
  Clock,
  CurrencyCircleDollar,
  FileText,
  Lightning,
  SignIn,
  SignOut,
  Users,
} from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { StatusBadge } from "@/components/status-badge";
import { useAuth } from "@/hooks/use-auth";
import {
  useClockIn,
  useClockOut,
  useMyAttendance,
  useTeamAttendance,
  useCorrectionRequests,
} from "@/hooks/use-attendance";
import { useLeaveBalance, useLeaveRequests } from "@/hooks/use-leave";
import { usePayrollRuns } from "@/hooks/use-payroll";
import { useEmployees } from "@/hooks/use-employees";
import { useUsers, useAuditLogs } from "@/hooks/use-users";

export const Route = createFileRoute("/_dashboard/")({
  component: DashboardHome,
});

function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function DashboardHome() {
  const { user } = useAuth();

  if (!user) return null;

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold">
          Welcome back{user.name ? `, ${user.name}` : ""}
        </h1>
        <p className="text-sm capitalize text-muted-foreground">
          {user.role} dashboard
        </p>
      </div>

      {user.role === "employee" && <EmployeeDashboard />}
      {user.role === "manager" && <ManagerDashboard />}
      {(user.role === "admin" || user.role === "hr") && <AdminHrDashboard role={user.role} />}
    </div>
  );
}

// ─── Shared Components ──────────────────────────────────────────────────────

function QuickActionCard({
  title,
  description,
  icon,
  to,
  onClick,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  to?: string;
  onClick?: () => void;
}) {
  const content = (
    <Card className="cursor-pointer transition-colors hover:bg-muted/50">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          {icon}
          <CardTitle className="text-sm">{title}</CardTitle>
        </div>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
    </Card>
  );

  if (to) {
    return <Link to={to as string}>{content}</Link>;
  }

  return <button onClick={onClick} className="text-left">{content}</button>;
}

function StatCard({
  title,
  value,
  icon,
  to,
}: {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  to?: string;
}) {
  const content = (
    <Card>
      <CardContent className="pt-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-heading text-2xl font-semibold">{value}</p>
            <p className="text-xs text-muted-foreground">{title}</p>
          </div>
          {icon}
        </div>
      </CardContent>
    </Card>
  );

  if (to) {
    return <Link to={to as string}>{content}</Link>;
  }

  return content;
}

// ─── Employee Dashboard ─────────────────────────────────────────────────────

function EmployeeDashboard() {
  const { user } = useAuth();
  const today = React.useMemo(() => new Date(), []);

  const monthStart = React.useMemo(() => {
    const d = new Date(today);
    d.setDate(1);
    return toISODate(d);
  }, [today]);

  const monthEnd = React.useMemo(() => {
    const d = new Date(today);
    d.setMonth(d.getMonth() + 1, 0);
    return toISODate(d);
  }, [today]);

  const { data: attendance, isLoading: attendanceLoading } = useMyAttendance({
    from: monthStart,
    to: monthEnd,
  });

  const clockIn = useClockIn();
  const clockOut = useClockOut();

  const todayRecord = attendance?.find(
    (r) => r.attendance_date === toISODate(today)
  );
  const isClockedIn = !!todayRecord?.clock_in && !todayRecord?.clock_out;

  const handleClock = async () => {
    if (isClockedIn) {
      await clockOut.mutateAsync(undefined);
    } else {
      await clockIn.mutateAsync(undefined);
    }
  };

  const attendanceStats = React.useMemo(() => {
    const stats = { present: 0, absent: 0, late: 0 };
    for (const r of attendance ?? []) {
      if (r.status in stats) stats[r.status as keyof typeof stats]++;
    }
    return stats;
  }, [attendance]);

  return (
    <>
      {/* Quick Actions */}
      <div>
        <h2 className="mb-3 font-heading text-sm font-medium">Quick Actions</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <QuickActionCard
            title={isClockedIn ? "Clock Out" : "Clock In"}
            description={
              isClockedIn
                ? `Clocked in at ${todayRecord?.clock_in}`
                : "Start your workday"
            }
            icon={
              isClockedIn ? (
                <SignOut size={18} className="text-primary" />
              ) : (
                <SignIn size={18} className="text-primary" />
              )
            }
            onClick={handleClock}
          />
          <QuickActionCard
            title="View Payslip"
            description="See your latest payslip"
            icon={<FileText size={18} className="text-primary" />}
            to="/reports/payslips"
          />
          <QuickActionCard
            title="Request Leave"
            description="Submit a leave request"
            icon={<CalendarCheck size={18} className="text-primary" />}
            to="/leave/requests/new"
          />
        </div>
      </div>

      {/* Attendance Summary */}
      <div>
        <h2 className="mb-3 font-heading text-sm font-medium">
          My Attendance This Month
        </h2>
        {attendanceLoading ? (
          <div className="grid gap-3 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard
              title="Present"
              value={attendanceStats.present}
              icon={<CalendarCheck size={20} className="text-emerald-500" />}
            />
            <StatCard
              title="Absent"
              value={attendanceStats.absent}
              icon={<CalendarCheck size={20} className="text-red-500" />}
            />
            <StatCard
              title="Late"
              value={attendanceStats.late}
              icon={<Clock size={20} className="text-amber-500" />}
            />
          </div>
        )}
      </div>

      {/* Leave Balance */}
      {user && <EmployeeLeaveBalance employeeId={user.id} />}
    </>
  );
}

function EmployeeLeaveBalance({ employeeId }: { employeeId: string }) {
  const { data: balances, isLoading } = useLeaveBalance(employeeId);

  return (
    <div>
      <h2 className="mb-3 font-heading text-sm font-medium">My Leave Balance</h2>
      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {(balances ?? []).map((b) => (
            <Card key={b.leave_type_id}>
              <CardContent className="pt-4">
                <p className="font-heading text-2xl font-semibold">
                  {b.balance}
                </p>
                <p className="text-xs text-muted-foreground">
                  {b.leave_type_name}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Manager Dashboard ──────────────────────────────────────────────────────

function ManagerDashboard() {
  const today = React.useMemo(() => toISODate(new Date()), []);

  const { data: teamAttendance, isLoading: teamLoading } = useTeamAttendance({
    from: today,
    to: today,
  });

  const { data: pendingLeave, isLoading: leaveLoading } = useLeaveRequests({
    status: "pending",
  });

  const { data: pendingCorrections, isLoading: correctionsLoading } =
    useCorrectionRequests({ status: "pending" });

  const teamStats = React.useMemo(() => {
    const stats = { present: 0, absent: 0, late: 0 };
    for (const r of teamAttendance ?? []) {
      if (r.status in stats) stats[r.status as keyof typeof stats]++;
    }
    return stats;
  }, [teamAttendance]);

  return (
    <>
      {/* Quick Actions */}
      <div>
        <h2 className="mb-3 font-heading text-sm font-medium">Quick Actions</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <QuickActionCard
            title="Team Attendance"
            description="View your team's attendance"
            icon={<Users size={18} className="text-primary" />}
            to="/attendance/team"
          />
          <QuickActionCard
            title="Approve Leave Requests"
            description={`${pendingLeave?.length ?? 0} pending approvals`}
            icon={<CalendarCheck size={18} className="text-primary" />}
            to="/leave/requests"
          />
        </div>
      </div>

      {/* Team Attendance Today */}
      <div>
        <h2 className="mb-3 font-heading text-sm font-medium">
          Team Attendance Today
        </h2>
        {teamLoading ? (
          <div className="grid gap-3 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard
              title="Present"
              value={teamStats.present}
              icon={<CalendarCheck size={20} className="text-emerald-500" />}
            />
            <StatCard
              title="Absent"
              value={teamStats.absent}
              icon={<CalendarCheck size={20} className="text-red-500" />}
            />
            <StatCard
              title="Late"
              value={teamStats.late}
              icon={<Clock size={20} className="text-amber-500" />}
            />
          </div>
        )}
      </div>

      {/* Pending Approvals */}
      <div>
        <h2 className="mb-3 font-heading text-sm font-medium">
          Pending Approvals
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {leaveLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <StatCard
              title="Leave Requests"
              value={pendingLeave?.length ?? 0}
              icon={<CalendarCheck size={20} className="text-blue-500" />}
              to="/leave/requests"
            />
          )}
          {correctionsLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <StatCard
              title="Correction Requests"
              value={pendingCorrections?.length ?? 0}
              icon={<Clock size={20} className="text-amber-500" />}
              to="/attendance/corrections"
            />
          )}
        </div>
      </div>
    </>
  );
}

// ─── Admin/HR Dashboard ─────────────────────────────────────────────────────

function AdminHrDashboard({ role }: { role: "admin" | "hr" }) {
  const { data: runs, isLoading: runsLoading } = usePayrollRuns();
  const { data: employees, isLoading: employeesLoading } = useEmployees();
  const { data: users, isLoading: usersLoading } = useUsers();
  const { data: pendingLeave } = useLeaveRequests({ status: "pending" });
  const { data: pendingCorrections } = useCorrectionRequests({
    status: "pending",
  });
  const { data: auditLogs, isLoading: logsLoading } = useAuditLogs();

  const latestRun = runs?.[0];

  const employeeStats = React.useMemo(() => {
    const stats = { active: 0, inactive: 0, total: 0 };
    for (const e of employees ?? []) {
      stats.total++;
      if (e.status === "active") stats.active++;
      else stats.inactive++;
    }
    return stats;
  }, [employees]);

  const activeUsers = React.useMemo(
    () => (users ?? []).filter((u) => u.is_active).length,
    [users]
  );

  const recentLogs = React.useMemo(
    () => (auditLogs ?? []).slice(0, 5),
    [auditLogs]
  );

  return (
    <>
      {/* Quick Actions */}
      <div>
        <h2 className="mb-3 font-heading text-sm font-medium">Quick Actions</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <QuickActionCard
            title="Run Payroll"
            description="Process payroll for this period"
            icon={<CurrencyCircleDollar size={18} className="text-primary" />}
            to="/payroll"
          />
          <QuickActionCard
            title="View Reports"
            description="Generate payroll and attendance reports"
            icon={<FileText size={18} className="text-primary" />}
            to="/reports/payslips"
          />
          <QuickActionCard
            title="Manage Employees"
            description="Add, edit, or view employees"
            icon={<Users size={18} className="text-primary" />}
            to="/employees"
          />
        </div>
      </div>

      {/* System Overview */}
      <div>
        <h2 className="mb-3 font-heading text-sm font-medium">System Overview</h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {employeesLoading ? (
            <>
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </>
          ) : (
            <>
              <StatCard
                title="Total Employees"
                value={employeeStats.total}
                icon={<Users size={20} className="text-primary" />}
                to="/employees"
              />
              <StatCard
                title="Active Employees"
                value={employeeStats.active}
                icon={<Users size={20} className="text-emerald-500" />}
              />
            </>
          )}
          {usersLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <StatCard
              title="Active Users"
              value={activeUsers}
              icon={<Users size={20} className="text-blue-500" />}
            />
          )}
          <StatCard
            title="Pending Approvals"
            value={(pendingLeave?.length ?? 0) + (pendingCorrections?.length ?? 0)}
            icon={<Lightning size={20} className="text-amber-500" />}
          />
        </div>
      </div>

      {/* Recent Payroll */}
      {runsLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : latestRun ? (
        <div>
          <h2 className="mb-3 font-heading text-sm font-medium">
            Recent Payroll Run
          </h2>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm">
                    {latestRun.period_start} → {latestRun.period_end}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {latestRun.total_employees} employees
                  </CardDescription>
                </div>
                <StatusBadge status={latestRun.status} />
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Gross</p>
                    <p className="text-sm font-medium">
                      ${latestRun.total_gross.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Deductions</p>
                    <p className="text-sm font-medium">
                      ${latestRun.total_deductions.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Net</p>
                    <p className="text-sm font-medium">
                      ${latestRun.total_net.toLocaleString()}
                    </p>
                  </div>
                </div>
                <Link to={`/payroll/runs/${latestRun.id}` as string}>
                  <Button size="sm" variant="ghost">
                    View
                    <ArrowRight size={14} className="ml-1" />
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Recent Audit Logs (admin only) */}
      {role === "admin" && (
        <div>
          <h2 className="mb-3 font-heading text-sm font-medium">
            Recent Audit Logs
          </h2>
          <Card>
            <CardContent className="pt-4">
              {logsLoading ? (
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {recentLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between rounded-md border p-2 text-xs"
                    >
                      <div>
                        <p className="font-medium">
                          {log.user_email ?? "System"}
                        </p>
                        <p className="text-muted-foreground">
                          {log.action} on {log.entity_type}
                        </p>
                      </div>
                      <p className="text-muted-foreground">
                        {new Date(log.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  ))}
                  {recentLogs.length === 0 && (
                    <p className="text-center text-sm text-muted-foreground">
                      No recent audit logs
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
