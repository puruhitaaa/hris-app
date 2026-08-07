import { createFileRoute, redirect } from "@tanstack/react-router";
import * as React from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { DataTable, type ColumnDef } from "@/components/data-table";
import {
  DateRangePicker,
  type DateRange,
} from "@/components/date-range-picker";
import { StatusBadge } from "@/components/status-badge";
import { useAllAttendance } from "@/hooks/use-attendance";
import type { AttendanceRecord } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/attendance/all")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin" && user.role !== "hr")
      throw redirect({ to: "/" });
  },
  component: AllAttendancePage,
});

function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function AllAttendancePage() {
  const today = React.useMemo(() => new Date(), []);
  const weekAgo = React.useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d;
  }, []);

  const [range, setRange] = React.useState<DateRange | undefined>({
    from: weekAgo,
    to: today,
  });
  const [status, setStatus] = React.useState("all");
  const [department, setDepartment] = React.useState("");

  const { data: records, isLoading } = useAllAttendance({
    from: range?.from ? toISODate(range.from) : undefined,
    to: range?.to ? toISODate(range.to) : undefined,
    status: status === "all" ? undefined : status,
    department: department || undefined,
  });

  const columns: ColumnDef<AttendanceRecord>[] = [
    {
      key: "employee",
      header: "Employee",
      accessor: (r) => (
        <div>
          <p className="font-medium">{r.employee_name ?? r.employee_id}</p>
          <p className="text-xs text-muted-foreground">{r.employee_number}</p>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date",
      accessor: (r) => r.attendance_date,
      sortKey: (r) => r.attendance_date,
    },
    {
      key: "clock_in",
      header: "Clock In",
      accessor: (r) => r.clock_in ?? "—",
    },
    {
      key: "clock_out",
      header: "Clock Out",
      accessor: (r) => r.clock_out ?? "—",
    },
    {
      key: "status",
      header: "Status",
      accessor: (r) => <StatusBadge status={r.status} />,
      sortKey: (r) => r.status,
    },
    {
      key: "hours_worked",
      header: "Hours",
      accessor: (r) => (r.hours_worked != null ? `${r.hours_worked}h` : "—"),
      sortKey: (r) => r.hours_worked ?? 0,
    },
    {
      key: "overtime",
      header: "Overtime",
      accessor: (r) => (r.overtime_hours > 0 ? `${r.overtime_hours}h` : "—"),
      sortKey: (r) => r.overtime_hours,
    },
  ];

  const handleExport = () => {
    // ponytail: placeholder CSV export; upgrade path is a GET /api/attendance/export endpoint
    const headers = ["Employee", "Date", "Clock In", "Clock Out", "Status", "Hours", "Overtime"];
    const rows = (records ?? []).map((r) => [
      r.employee_name ?? r.employee_id,
      r.attendance_date,
      r.clock_in ?? "",
      r.clock_out ?? "",
      r.status,
      r.hours_worked ?? "",
      r.overtime_hours,
    ]);
    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${toISODate(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">All Attendance</h2>
        <Button size="sm" variant="outline" onClick={handleExport}>
          <DownloadSimple size={14} className="mr-1" />
          Export CSV
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <DateRangePicker value={range} onChange={setRange} />
        <Select value={status} onValueChange={(v) => setStatus(v as string)}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="present">Present</SelectItem>
            <SelectItem value="absent">Absent</SelectItem>
            <SelectItem value="late">Late</SelectItem>
            <SelectItem value="early_departure">Early Departure</SelectItem>
            <SelectItem value="leave">Leave</SelectItem>
            <SelectItem value="holiday">Holiday</SelectItem>
          </SelectContent>
        </Select>
        <input
          type="text"
          placeholder="Department"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          className="h-8 w-40 rounded-md border border-input bg-input/20 px-2.5 text-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
        />
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <DataTable
          data={records ?? []}
          columns={columns}
          searchable
          searchKeys={(r) => [
            r.employee_name ?? "",
            r.employee_number ?? "",
            r.status,
          ]}
          emptyMessage="No attendance records found."
        />
      )}
    </div>
  );
}
