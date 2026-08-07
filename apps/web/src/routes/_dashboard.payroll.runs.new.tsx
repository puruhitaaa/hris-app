import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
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
import { useEmployees } from "@/hooks/use-employees";
import { useCreatePayrollRun } from "@/hooks/use-payroll";

export const Route = createFileRoute("/_dashboard/payroll/runs/new")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin" && user.role !== "hr")
      throw redirect({ to: "/" });
  },
  component: NewPayrollRunPage,
});

function NewPayrollRunPage() {
  const navigate = useNavigate();
  const createRun = useCreatePayrollRun();
  const { data: employees } = useEmployees({ status: "active" });

  const [form, setForm] = React.useState({
    period_start: "",
    period_end: "",
  });
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.period_start || !form.period_end) {
      setError("Both period dates are required.");
      return;
    }
    if (form.period_end < form.period_start) {
      setError("Period end must be after period start.");
      return;
    }
    try {
      const run = await createRun.mutateAsync(form);
      navigate({ to: `/payroll/runs/${run.id}` as string });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create payroll run");
    }
  };

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle>Initiate Payroll Run</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="period-start">Period Start *</Label>
                <Input
                  id="period-start"
                  type="date"
                  value={form.period_start}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, period_start: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="period-end">Period End *</Label>
                <Input
                  id="period-end"
                  type="date"
                  value={form.period_end}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, period_end: e.target.value }))
                  }
                  required
                />
              </div>
            </div>

            {/* Preview */}
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs font-medium text-muted-foreground">Preview</p>
              <p className="mt-1 text-sm">
                <span className="font-semibold">{employees?.length ?? "—"}</span>{" "}
                active employees will be included
              </p>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate({ to: "/payroll" })}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createRun.isPending}>
                {createRun.isPending ? "Creating..." : "Create Draft Run"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
