import * as React from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  CalendarCheck,
  CaretDown,
  ChartBar,
  CurrencyCircleDollar,
  Database,
  House,
  ShieldCheck,
  SignOut,
  Users,
} from "@phosphor-icons/react";
import { cn } from "@hris-app/ui/lib/utils";
import { Separator } from "@hris-app/ui/components/separator";
import { Avatar, AvatarFallback } from "@hris-app/ui/components/avatar";
import { useAuth } from "@/hooks/use-auth";
import type { UserRole } from "@/lib/auth";

interface NavItem {
  label: string;
  to: string;
  icon?: React.ReactNode;
  roles?: UserRole[];
}

interface NavSection {
  label: string;
  icon: React.ReactNode;
  items: NavItem[];
  roles?: UserRole[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    label: "Master Data",
    icon: <Database size={16} />,
    roles: ["admin", "hr"],
    items: [
      { label: "Employees", to: "/employees", roles: ["admin", "hr"] },
      { label: "Organization", to: "/organization", roles: ["admin", "hr"] },
      { label: "Shifts", to: "/shifts", roles: ["admin", "hr"] },
      { label: "Roster", to: "/roster", roles: ["admin", "hr"] },
      { label: "Competencies", to: "/competencies", roles: ["admin", "hr"] },
    ],
  },
  {
    label: "Attendance",
    icon: <CalendarCheck size={16} />,
    items: [
      { label: "My Attendance", to: "/attendance/my" },
      { label: "Team Attendance", to: "/attendance/team", roles: ["admin", "hr", "manager"] },
      { label: "All Attendance", to: "/attendance/all", roles: ["admin", "hr"] },
      { label: "Corrections", to: "/attendance/corrections" },
      { label: "Holidays", to: "/attendance/holidays", roles: ["admin", "hr"] },
      { label: "Leave Requests", to: "/leave/requests" },
    ],
  },
  {
    label: "Payroll",
    icon: <CurrencyCircleDollar size={16} />,
    items: [
      { label: "Payroll Runs", to: "/payroll", roles: ["admin", "hr"] },
      { label: "Movements", to: "/payroll/movements" },
    ],
  },
  {
    label: "Reports",
    icon: <ChartBar size={16} />,
    roles: ["admin", "hr"],
    items: [
      { label: "Payslips", to: "/reports/payslips", roles: ["admin", "hr"] },
      { label: "Payroll Summary", to: "/reports/payroll-summary", roles: ["admin", "hr"] },
      { label: "Period Comparison", to: "/reports/payroll-comparison", roles: ["admin", "hr"] },
    ],
  },
  {
    label: "Administration",
    icon: <ShieldCheck size={16} />,
    roles: ["admin", "hr"],
    items: [
      { label: "Leave Types", to: "/leave/types", roles: ["admin", "hr"] },
      { label: "Users", to: "/users", roles: ["admin"] },
      { label: "Audit Logs", to: "/audit-logs", roles: ["admin"] },
    ],
  },
];

function canSee(roles: UserRole[] | undefined, userRole: UserRole) {
  return !roles || roles.includes(userRole);
}

function NavGroup({ section, userRole }: { section: NavSection; userRole: UserRole }) {
  const [open, setOpen] = React.useState(true);
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;

  const visibleItems = section.items.filter((item) => canSee(item.roles, userRole));
  if (visibleItems.length === 0) return null;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        {section.icon}
        <span className="flex-1 text-left">{section.label}</span>
        <CaretDown
          size={12}
          className={cn("transition-transform", !open && "-rotate-90")}
        />
      </button>
      {open && (
        <div className="mt-0.5 flex flex-col gap-0.5 pl-4">
          {visibleItems.map((item) => {
            const isActive = pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "rounded-md px-2 py-1.5 text-xs transition-colors",
                  isActive
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const { user, logout } = useAuth();
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;

  if (!user) return null;

  const initials = (user.name ?? user.email)
    .split(/[\s@]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

  return (
    <aside className="flex h-svh w-56 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div className="flex h-12 items-center gap-2 border-b px-4">
        <Users size={20} className="text-primary" />
        <span className="font-heading text-sm font-semibold">HRIS</span>
      </div>

      <nav className="flex-1 overflow-y-auto p-2">
        <div className="flex flex-col gap-1">
          <Link
            to="/"
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
              pathname === "/"
                ? "bg-primary/10 font-medium text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <House size={16} />
            Dashboard
          </Link>

          <Separator className="my-2" />

          {NAV_SECTIONS.filter((s) => canSee(s.roles, user.role)).map((section) => (
            <NavGroup key={section.label} section={section} userRole={user.role} />
          ))}
        </div>
      </nav>

      <div className="border-t p-3">
        <div className="flex items-center gap-2">
          <Avatar className="size-7">
            <AvatarFallback className="text-[0.625rem]">{initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{user.name ?? user.email}</p>
            <p className="truncate text-[0.625rem] capitalize text-muted-foreground">
              {user.role}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Sign out"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <SignOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}
