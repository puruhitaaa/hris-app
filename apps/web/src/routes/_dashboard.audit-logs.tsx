import { createFileRoute, redirect } from "@tanstack/react-router";
import * as React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@hris-app/ui/components/table";
import { Input } from "@hris-app/ui/components/input";
import { Label } from "@hris-app/ui/components/label";
import { DateRangePicker, type DateRange } from "@/components/date-range-picker";
import { useAuditLogs } from "@/hooks/use-users";
import { useUsers } from "@/hooks/use-users";
import type { AuditLog } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/audit-logs")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin") throw redirect({ to: "/" });
  },
  component: AuditLogsPage,
});

function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function JsonCell({ value }: { value: Record<string, unknown> | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return (
    <pre className="max-h-32 max-w-64 overflow-auto rounded bg-muted/50 p-1.5 text-[0.625rem]">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function AuditLogsPage() {
  const [userId, setUserId] = React.useState<string>("all");
  const [action, setAction] = React.useState("");
  const [entityType, setEntityType] = React.useState("");
  const [range, setRange] = React.useState<DateRange | undefined>(undefined);

  const { data: users } = useUsers();
  const { data: logs, isLoading } = useAuditLogs({
    user_id: userId === "all" ? undefined : userId,
    action: action || undefined,
    entity_type: entityType || undefined,
    start_date: range?.from ? toISODate(range.from) : undefined,
    end_date: range?.to ? toISODate(range.to) : undefined,
  });

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-xl font-semibold">Audit Logs</h1>
        <p className="text-sm text-muted-foreground">
          System activity and change history
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label className="text-xs">User</Label>
          <Select value={userId} onValueChange={(v) => setUserId(v as string)}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="All users" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Users</SelectItem>
              {(users ?? []).map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name ?? u.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs">Action</Label>
          <Input
            placeholder="e.g. create, update"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs">Entity Type</Label>
          <Input
            placeholder="e.g. employee"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs">Date Range</Label>
          <DateRangePicker value={range} onChange={setRange} />
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (logs ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">No audit logs found.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Old Values</TableHead>
                <TableHead>New Values</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(logs ?? []).map((log: AuditLog) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {new Date(log.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-xs">
                    {log.user_email ?? log.user_id ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-medium">
                      {log.action}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs">
                    {log.entity_type}
                    {log.entity_id && (
                      <span className="ml-1 text-muted-foreground">
                        ({log.entity_id.slice(0, 8)}…)
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <JsonCell value={log.old_values} />
                  </TableCell>
                  <TableCell>
                    <JsonCell value={log.new_values} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
