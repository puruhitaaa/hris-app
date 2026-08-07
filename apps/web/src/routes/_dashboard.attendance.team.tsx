import { createFileRoute, redirect } from "@tanstack/react-router";
import * as React from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import {
  DateRangePicker,
  type DateRange,
} from "@/components/date-range-picker";
import { StatusBadge } from "@/components/status-badge";
import { useTeamAttendance } from "@/hooks/use-attendance";
import type { AttendanceRecord } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/attendance/team")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (!["admin", "hr", "manager"].includes(user.role))
      throw redirect({ to: "/" });
  },
  component: TeamAttendancePage,
});

function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function TeamAttendancePage() {
  const today = React.useMemo(() => new Date(), []);
  const [range, setRange] = React.useState<DateRange | undefined>({
    from: today,
    to: today,
  });

  const { data: records, isLoading } = useTeamAttendance({
    from: range?.from ? toISODate(range.from) : undefined,
    to: range?.to ? toISODate(range.to) : undefined,
  });

  const [selected, setSelected] = React.useState<string | null>(null);

  // Summary stats
  const stats = React.useMemo(() => {
    const s = { present: 0, absent: 0, late: 0, leave: 0 };
    for (const r of records ?? []) {
      if (r.status in s) s[r.status as keyof typeof s]++;
    }
    return s;
  }, [records]);

  // Group by employee
  const byEmployee = React.useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of records ?? []) {
      const key = r.employee_id;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return map;
  }, [records]);

  const employeeList = React.useMemo(
    () => Array.from(byEmployee.entries()),
    [byEmployee]
  );

  const selectedRecords = selected ? (byEmployee.get(selected) ?? []) : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Team Attendance</h2>
        <DateRangePicker value={range} onChange={setRange} />
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-4 gap-3">
        {(
          [
            { label: "Present", value: stats.present, color: "text-emerald-500" },
            { label: "Absent", value: stats.absent, color: "text-red-500" },
            { label: "Late", value: stats.late, color: "text-amber-500" },
            { label: "On Leave", value: stats.leave, color: "text-blue-500" },
          ] as const
        ).map(({ label, value, color }) => (
          <Card key={label}>
            <CardContent className="pt-4">
              <p className={`font-heading text-2xl font-semibold ${color}`}>
                {value}
              </p>
              <p className="text-xs text-muted-foreground">{label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : employeeList.length === 0 ? (
        <p className="text-sm text-muted-foreground">No attendance records found.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Employee List */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Team Members</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1 p-2">
              {employeeList.map(([empId, recs]) => {
                const latest = recs[recs.length - 1];
                return (
                  <button
                    key={empId}
                    onClick={() =>
                      setSelected(selected === empId ? null : empId)
                    }
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50 ${
                      selected === empId ? "bg-muted" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {latest.employee_name ?? empId}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {latest.employee_number ?? ""}
                      </p>
                    </div>
                    <StatusBadge status={latest.status} />
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {/* Detail Panel */}
          {selected && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">
                  {selectedRecords[0]?.employee_name ?? selected} — Detail
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-1">
                  {selectedRecords.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center gap-3 rounded-md px-2 py-1.5 text-xs"
                    >
                      <span className="w-24 text-muted-foreground">
                        {r.attendance_date}
                      </span>
                      <StatusBadge status={r.status} />
                      <span className="ml-auto text-muted-foreground">
                        {r.clock_in ?? "—"} → {r.clock_out ?? "—"}
                      </span>
                      {r.hours_worked != null && (
                        <span className="text-muted-foreground">
                          {r.hours_worked}h
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
