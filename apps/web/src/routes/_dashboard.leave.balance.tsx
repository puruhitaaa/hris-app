import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { useLeaveBalance } from "@/hooks/use-leave";
import { useEmployees } from "@/hooks/use-employees";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_dashboard/leave/balance")({
  component: LeaveBalancePage,
});

function LeaveBalancePage() {
  const { user } = useAuth();
  const isAdminHr = user?.role === "admin" || user?.role === "hr";

  // Admin/HR can select any employee; employees see their own balance.
  // ponytail: looks up employee by user_id from list; upgrade path is a
  // dedicated GET /api/employees/me endpoint.
  const { data: employees } = useEmployees();
  const currentEmployee = employees?.find((e) => e.user_id === user?.id);

  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState<string>("");

  React.useEffect(() => {
    if (!selectedEmployeeId && currentEmployee) {
      setSelectedEmployeeId(currentEmployee.id);
    }
  }, [currentEmployee, selectedEmployeeId]);

  const effectiveEmployeeId = isAdminHr
    ? selectedEmployeeId
    : (currentEmployee?.id ?? "");

  const { data: balances, isLoading } = useLeaveBalance(effectiveEmployeeId);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Leave Balance</h2>
        {isAdminHr && (
          <Select
            value={effectiveEmployeeId}
            onValueChange={(v) => setSelectedEmployeeId(v as string)}
          >
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Select employee" />
            </SelectTrigger>
            <SelectContent>
              {(employees ?? []).map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.first_name} {e.last_name} ({e.employee_number})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (balances ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No balance data available.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {(balances ?? []).map((b) => (
            <Card key={b.leave_type_id}>
              <CardHeader>
                <CardTitle>{b.leave_type_name}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-heading text-2xl font-semibold">
                  {b.balance}
                </p>
                <p className="text-xs text-muted-foreground">
                  days available
                </p>
                {(typeof b.accrued === "number" ||
                  typeof b.used === "number") && (
                  <div className="mt-2 flex gap-3 text-xs text-muted-foreground">
                    {typeof b.accrued === "number" && (
                      <span>Accrued: {b.accrued}</span>
                    )}
                    {typeof b.used === "number" && <span>Used: {b.used}</span>}
                    {typeof b.carried_over === "number" && (
                      <span>Carried: {b.carried_over}</span>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
