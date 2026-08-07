import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { SignIn, SignOut } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import { Calendar } from "@hris-app/ui/components/calendar";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { StatusBadge } from "@/components/status-badge";
import {
  useClockIn,
  useClockOut,
  useMyAttendance,
} from "@/hooks/use-attendance";
import type { AttendanceRecord } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/attendance/my")({
  component: MyAttendancePage,
});

function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

const STATUS_COLORS: Record<string, string> = {
  present: "bg-emerald-500",
  absent: "bg-red-500",
  late: "bg-amber-500",
  early_departure: "bg-orange-500",
  leave: "bg-blue-500",
  holiday: "bg-purple-500",
  weekend: "bg-zinc-400",
};

function MyAttendancePage() {
  const today = React.useMemo(() => new Date(), []);
  const [month, setMonth] = React.useState(today);
  const [view, setView] = React.useState<"month" | "week">("month");

  const from = React.useMemo(() => {
    const d = new Date(month);
    d.setDate(1);
    return toISODate(d);
  }, [month]);

  const to = React.useMemo(() => {
    const d = new Date(month);
    d.setMonth(d.getMonth() + 1, 0);
    return toISODate(d);
  }, [month]);

  const { data: records, isLoading } = useMyAttendance({ from, to });
  const clockIn = useClockIn();
  const clockOut = useClockOut();

  const byDate = React.useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records ?? []) {
      map.set(r.attendance_date, r);
    }
    return map;
  }, [records]);

  const todayRecord = byDate.get(toISODate(today));
  const isClockedIn = !!todayRecord?.clock_in && !todayRecord?.clock_out;

  const handleClock = async () => {
    if (isClockedIn) {
      await clockOut.mutateAsync(undefined);
    } else {
      await clockIn.mutateAsync(undefined);
    }
  };

  const busy = clockIn.isPending || clockOut.isPending;

  // Get week dates for week view
  const weekDates = React.useMemo(() => {
    const start = new Date(today);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return toISODate(d);
    });
  }, [today]);

  const modifiers = React.useMemo(() => {
    const mods: Record<string, Date[]> = {};
    for (const r of records ?? []) {
      const d = new Date(r.attendance_date + "T00:00:00");
      if (!mods[r.status]) mods[r.status] = [];
      mods[r.status].push(d);
    }
    return mods;
  }, [records]);

  const modifiersStyles = React.useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    for (const [status, color] of Object.entries(STATUS_COLORS)) {
      styles[status] = { backgroundColor: `var(--${color.replace("bg-", "")})` };
    }
    return styles;
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {/* Clock In/Out Card */}
      <Card>
        <CardContent className="flex items-center justify-between pt-6">
          <div>
            <p className="text-sm font-medium">
              {today.toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </p>
            <p className="text-xs text-muted-foreground">
              {isClockedIn
                ? `Clocked in at ${todayRecord?.clock_in ?? "—"}`
                : todayRecord?.clock_out
                  ? `Clocked out at ${todayRecord.clock_out}`
                  : "Not clocked in yet"}
            </p>
          </div>
          <Button
            onClick={handleClock}
            disabled={busy || !!todayRecord?.clock_out}
            variant={isClockedIn ? "destructive" : "default"}
            size="sm"
          >
            {isClockedIn ? (
              <>
                <SignOut size={14} className="mr-1" />
                {busy ? "Clocking out..." : "Clock Out"}
              </>
            ) : (
              <>
                <SignIn size={14} className="mr-1" />
                {busy ? "Clocking in..." : "Clock In"}
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* View Toggle */}
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">My Attendance</h2>
        <div className="flex gap-1 rounded-md border p-0.5">
          {(["month", "week"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`rounded px-3 py-1 text-xs capitalize transition-colors ${
                view === v
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : view === "month" ? (
        /* Month View */
        <Card>
          <CardContent className="pt-4">
            <Calendar
              mode="single"
              month={month}
              onMonthChange={setMonth}
              modifiers={modifiers}
              modifiersStyles={modifiersStyles}
              className="w-full"
            />
            {/* Legend */}
            <div className="mt-3 flex flex-wrap gap-3">
              {Object.entries(STATUS_COLORS).map(([status, color]) => (
                <div key={status} className="flex items-center gap-1">
                  <span className={`size-2 rounded-full ${color}`} />
                  <span className="text-xs capitalize text-muted-foreground">
                    {status.replace(/_/g, " ")}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        /* Week View */
        <div className="grid grid-cols-7 gap-2">
          {weekDates.map((date) => {
            const record = byDate.get(date);
            const dayName = new Date(date + "T00:00:00").toLocaleDateString(
              "en-US",
              { weekday: "short" }
            );
            const dayNum = new Date(date + "T00:00:00").getDate();
            const isToday = date === toISODate(today);
            return (
              <Card
                key={date}
                className={`text-center ${isToday ? "border-primary" : ""}`}
              >
                <CardHeader className="pb-1 pt-3">
                  <p className="text-xs text-muted-foreground">{dayName}</p>
                  <p className="font-heading text-lg font-semibold">{dayNum}</p>
                </CardHeader>
                <CardContent className="pb-3">
                  {record ? (
                    <div className="flex flex-col items-center gap-1">
                      <StatusBadge status={record.status} />
                      {record.clock_in && (
                        <p className="text-[0.625rem] text-muted-foreground">
                          {record.clock_in}
                        </p>
                      )}
                      {record.clock_out && (
                        <p className="text-[0.625rem] text-muted-foreground">
                          {record.clock_out}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">—</p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Records Table */}
      {(records ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Records This Month</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-1">
              {(records ?? []).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 rounded-md px-2 py-1.5 text-xs hover:bg-muted/50"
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
  );
}
