import { Link, Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router";
import { cn } from "@hris-app/ui/lib/utils";

export const Route = createFileRoute("/_dashboard/reports")({
  beforeLoad: ({ location }) => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) {
      throw redirect({ to: "/login" });
    }
    const user = JSON.parse(userStr) as { role: string };
    // Employees can view their own payslip but not other reports.
    const { pathname } = location;
    if (user.role !== "admin" && user.role !== "hr" && !pathname.startsWith("/reports/payslip/")) {
      throw redirect({ to: "/" });
    }
  },
  component: ReportsLayout,
});

const NAV_ITEMS = [
  { label: "Payslips", to: "/reports/payslips" },
  { label: "Payroll Summary", to: "/reports/payroll-summary" },
  { label: "Period Comparison", to: "/reports/payroll-comparison" },
] as const;

function ReportsLayout() {
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-xl font-semibold">Reports</h1>
        <p className="text-sm text-muted-foreground">
          Generate and view payroll and attendance reports
        </p>
      </div>

      <nav className="flex gap-1 border-b">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "border-b-2 px-3 py-2 text-sm transition-colors",
                isActive
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <Outlet />
    </div>
  );
}
