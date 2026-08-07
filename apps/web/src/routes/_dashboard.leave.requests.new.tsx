import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { Button } from "@hris-app/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import { Input } from "@hris-app/ui/components/input";
import { Label } from "@hris-app/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Textarea } from "@hris-app/ui/components/textarea";
import {
  useCreateLeaveRequest,
  useLeaveBalance,
  useLeaveTypes,
} from "@/hooks/use-leave";
import { useEmployees } from "@/hooks/use-employees";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_dashboard/leave/requests/new")({
  component: LeaveRequestNewPage,
});

function LeaveRequestNewPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const create = useCreateLeaveRequest();
  const { data: leaveTypes } = useLeaveTypes();
  // ponytail: looks up employee by user_id; upgrade path is GET /api/employees/me.
  const { data: employees } = useEmployees();
  const currentEmployee = employees?.find((e) => e.user_id === user?.id);
  const { data: balances } = useLeaveBalance(currentEmployee?.id ?? "");

  const [form, setForm] = React.useState({
    leave_type_id: "",
    start_date: "",
    end_date: "",
    reason: "",
  });
  const [error, setError] = React.useState<string | null>(null);

  const selectedBalance = balances?.find(
    (b) => b.leave_type_id === form.leave_type_id
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.leave_type_id || !form.start_date || !form.end_date) {
      setError("Leave type, start date, and end date are required.");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("End date must be on or after start date.");
      return;
    }
    try {
      await create.mutateAsync({
        leave_type_id: form.leave_type_id,
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason || undefined,
      });
      navigate({ to: "/leave/requests" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit request");
    }
  };

  const activeTypes = (leaveTypes ?? []).filter((lt) => lt.is_active);

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-heading text-lg font-medium">New Leave Request</h2>
      <Card>
        <CardHeader>
          <CardTitle>Request Details</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex max-w-md flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Leave Type *</Label>
              <Select
                value={form.leave_type_id}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, leave_type_id: v as string }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select leave type" />
                </SelectTrigger>
                <SelectContent>
                  {activeTypes.map((lt) => (
                    <SelectItem key={lt.id} value={lt.id}>
                      {lt.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedBalance && (
                <p className="text-xs text-muted-foreground">
                  Available balance:{" "}
                  <span className="font-medium text-foreground">
                    {selectedBalance.balance} days
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="start_date">Start Date *</Label>
              <Input
                id="start_date"
                type="date"
                value={form.start_date}
                onChange={(e) =>
                  setForm((f) => ({ ...f, start_date: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="end_date">End Date *</Label>
              <Input
                id="end_date"
                type="date"
                value={form.end_date}
                onChange={(e) =>
                  setForm((f) => ({ ...f, end_date: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reason">Reason</Label>
              <Textarea
                id="reason"
                value={form.reason}
                onChange={(e) =>
                  setForm((f) => ({ ...f, reason: e.target.value }))
                }
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex gap-2">
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Submitting..." : "Submit Request"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate({ to: "/leave/requests" })}
              >
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
