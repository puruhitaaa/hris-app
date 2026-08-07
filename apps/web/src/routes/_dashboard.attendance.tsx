import { Link, Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { cn } from "@hris-app/ui/lib/utils";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_dashboard/attendance")({
  component: AttendanceLayout,
});

const NAV_ITEMS = [
  { label: "My Attendance", to: "/attendance/my" },
  { label: "Team Attendance", to: "/attendance/team", roles: ["admin", "hr", "manager"] },
  { label: "All Attendance", to: "/attendance/all", roles: ["admin", "hr"] },
  { label: "Corrections", to: "/attendance/corrections" },
  { label: "Holidays", to: "/attendance/holidays", roles: ["admin", "hr"] },
] as const;

function AttendanceLayout() {
  const { user } = useAuth();
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;

  const visible = NAV_ITEMS.filter(
    (item) =>
      !("roles" in item && item.roles) ||
      (user && (item.roles as readonly string[]).includes(user.role))
  );

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-xl font-semibold">Attendance</h1>
        <p className="text-sm text-muted-foreground">
          Track time, corrections, and holidays
        </p>
      </div>

      <nav className="flex gap-1 border-b">
        {visible.map((item) => {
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
