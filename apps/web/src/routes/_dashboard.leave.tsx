import { Link, Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { cn } from "@hris-app/ui/lib/utils";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_dashboard/leave")({
  component: LeaveLayout,
});

const NAV_ITEMS = [
  { label: "My Balance", to: "/leave/balance" },
  { label: "Requests", to: "/leave/requests" },
  { label: "Leave Types", to: "/leave/types", roles: ["admin", "hr"] },
] as const;

function LeaveLayout() {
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
        <h1 className="font-heading text-xl font-semibold">Leave</h1>
        <p className="text-sm text-muted-foreground">
          Manage leave balances, requests, and types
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
