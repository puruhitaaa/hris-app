import { createFileRoute, redirect, useParams } from "@tanstack/react-router";
import * as React from "react";
import { Lock, Play, CheckCircle, PencilSimple } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hris-app/ui/components/dialog";
import { Input } from "@hris-app/ui/components/input";
import { Label } from "@hris-app/ui/components/label";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { Textarea } from "@hris-app/ui/components/textarea";
import { DataTable, type ColumnDef } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { useAuth } from "@/hooks/use-auth";
import {
  useApprovePayrollRun,
  useLockPayrollRun,
  useOverridePayrollItem,
  usePayrollItems,
  usePayrollRun,
  useProcessPayrollRun,
  type OverridePayload,
} from "@/hooks/use-payroll";
import type { PayrollItem } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/payroll/runs/$id")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin" && user.role !== "hr")
      throw redirect({ to: "/" });
  },
  component: PayrollRunDetailPage,
});

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n);
}

interface OverrideForm {
  base_salary: string;
  overtime_pay: string;
  shift_allowance: string;
  bonus: string;
  other_earnings: string;
  tax_deduction: string;
  social_security: string;
  other_deductions: string;
  notes: string;
}

function PayrollRunDetailPage() {
  const { id } = useParams({ from: "/_dashboard/payroll/runs/$id" });
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const { data: run, isLoading: runLoading } = usePayrollRun(id);
  const { data: items, isLoading: itemsLoading } = usePayrollItems(id);
  const processRun = useProcessPayrollRun();
  const approveRun = useApprovePayrollRun();
  const lockRun = useLockPayrollRun();
  const overrideItem = useOverridePayrollItem();

  const [overriding, setOverriding] = React.useState<PayrollItem | null>(null);
  const [overrideForm, setOverrideForm] = React.useState<OverrideForm | null>(null);
  const [overrideError, setOverrideError] = React.useState<string | null>(null);

  const openOverride = (item: PayrollItem) => {
    setOverriding(item);
    setOverrideForm({
      base_salary: String(item.base_salary),
      overtime_pay: String(item.overtime_pay),
      shift_allowance: String(item.shift_allowance),
      bonus: String(item.bonus),
      other_earnings: String(item.other_earnings),
      tax_deduction: String(item.tax_deduction),
      social_security: String(item.social_security),
      other_deductions: String(item.other_deductions),
      notes: "",
    });
    setOverrideError(null);
  };

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overriding || !overrideForm) return;
    setOverrideError(null);
    if (!overrideForm.notes.trim()) {
      setOverrideError("Justification notes are required.");
      return;
    }
    const payload: OverridePayload = {
      itemId: overriding.id,
      base_salary: Number(overrideForm.base_salary),
      overtime_pay: Number(overrideForm.overtime_pay),
      shift_allowance: Number(overrideForm.shift_allowance),
      bonus: Number(overrideForm.bonus),
      other_earnings: Number(overrideForm.other_earnings),
      tax_deduction: Number(overrideForm.tax_deduction),
      social_security: Number(overrideForm.social_security),
      other_deductions: Number(overrideForm.other_deductions),
      notes: overrideForm.notes,
    };
    try {
      await overrideItem.mutateAsync(payload);
      setOverriding(null);
      setOverrideForm(null);
    } catch (err) {
      setOverrideError(err instanceof Error ? err.message : "Override failed");
    }
  };

  const busy =
    processRun.isPending || approveRun.isPending || lockRun.isPending;

  const columns: ColumnDef<PayrollItem>[] = [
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
      key: "base_salary",
      header: "Base",
      accessor: (r) => formatCurrency(r.base_salary),
      sortKey: (r) => r.base_salary,
    },
    {
      key: "overtime_pay",
      header: "Overtime",
      accessor: (r) => formatCurrency(r.overtime_pay),
      sortKey: (r) => r.overtime_pay,
    },
    {
      key: "allowances",
      header: "Allowances",
      accessor: (r) => formatCurrency(r.shift_allowance + r.bonus + r.other_earnings),
      sortKey: (r) => r.shift_allowance + r.bonus + r.other_earnings,
    },
    {
      key: "gross_pay",
      header: "Gross",
      accessor: (r) => formatCurrency(r.gross_pay),
      sortKey: (r) => r.gross_pay,
    },
    {
      key: "total_deductions",
      header: "Deductions",
      accessor: (r) => formatCurrency(r.total_deductions),
      sortKey: (r) => r.total_deductions,
    },
    {
      key: "net_pay",
      header: "Net Pay",
      accessor: (r) => (
        <span className="font-medium">{formatCurrency(r.net_pay)}</span>
      ),
      sortKey: (r) => r.net_pay,
    },
    ...(run?.status !== "locked"
      ? [
          {
            key: "actions",
            header: "",
            accessor: (row: PayrollItem) => (
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="ghost"
                  title="Override"
                  onClick={() => openOverride(row)}
                >
                  <PencilSimple size={14} />
                </Button>
              </div>
            ),
            className: "w-16",
          } satisfies ColumnDef<PayrollItem>,
        ]
      : []),
  ];

  if (runLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!run) {
    return <p className="text-sm text-muted-foreground">Payroll run not found.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-heading text-lg font-medium">
              {run.period_start} → {run.period_end}
            </h2>
            <StatusBadge status={run.status} />
          </div>
          <p className="text-sm text-muted-foreground">Payroll Run Detail</p>
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          {run.status === "draft" && (
            <Button
              size="sm"
              onClick={() => processRun.mutateAsync(run.id)}
              disabled={busy}
            >
              <Play size={14} className="mr-1" />
              {processRun.isPending ? "Processing..." : "Process"}
            </Button>
          )}
          {run.status === "processing" && (
            <Button size="sm" disabled>
              Processing...
            </Button>
          )}
          {run.status === "pending_approval" && isAdmin && (
            <Button
              size="sm"
              onClick={() => approveRun.mutateAsync(run.id)}
              disabled={busy}
            >
              <CheckCircle size={14} className="mr-1" />
              {approveRun.isPending ? "Approving..." : "Approve"}
            </Button>
          )}
          {run.status === "approved" && isAdmin && (
            <Button
              size="sm"
              onClick={() => lockRun.mutateAsync(run.id)}
              disabled={busy}
            >
              <Lock size={14} className="mr-1" />
              {lockRun.isPending ? "Locking..." : "Lock"}
            </Button>
          )}
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-4 gap-3">
        {(
          [
            { label: "Employees", value: run.total_employees },
            { label: "Gross", value: formatCurrency(run.total_gross) },
            { label: "Deductions", value: formatCurrency(run.total_deductions) },
            { label: "Net", value: formatCurrency(run.total_net) },
          ] as const
        ).map(({ label, value }) => (
          <Card key={label}>
            <CardContent className="pt-4">
              <p className="font-heading text-xl font-semibold">{value}</p>
              <p className="text-xs text-muted-foreground">{label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Payroll Items */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Payroll Items</CardTitle>
        </CardHeader>
        <CardContent>
          {itemsLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <DataTable
              data={items ?? []}
              columns={columns}
              searchable
              searchKeys={(r) => [r.employee_name ?? "", r.employee_number ?? ""]}
              emptyMessage="No payroll items found."
            />
          )}
        </CardContent>
      </Card>

      {/* Override Dialog */}
      <Dialog
        open={!!overriding}
        onOpenChange={(open) => {
          if (!open) {
            setOverriding(null);
            setOverrideForm(null);
            setOverrideError(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Override — {overriding?.employee_name ?? overriding?.employee_id}
            </DialogTitle>
          </DialogHeader>
          {overrideForm && (
            <form onSubmit={handleOverride} className="grid grid-cols-2 gap-3">
              {(
                [
                  ["base_salary", "Base Salary"],
                  ["overtime_pay", "Overtime Pay"],
                  ["shift_allowance", "Shift Allowance"],
                  ["bonus", "Bonus"],
                  ["other_earnings", "Other Earnings"],
                  ["tax_deduction", "Tax Deduction"],
                  ["social_security", "Social Security"],
                  ["other_deductions", "Other Deductions"],
                ] as [keyof OverrideForm, string][]
              ).map(([key, label]) => (
                <div key={key} className="flex flex-col gap-1.5">
                  <Label htmlFor={`ov-${key}`}>{label}</Label>
                  <Input
                    id={`ov-${key}`}
                    type="number"
                    step="0.01"
                    min="0"
                    value={overrideForm[key]}
                    onChange={(e) =>
                      setOverrideForm((f) =>
                        f ? { ...f, [key]: e.target.value } : f
                      )
                    }
                  />
                </div>
              ))}
              <div className="col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="ov-notes">Justification *</Label>
                <Textarea
                  id="ov-notes"
                  value={overrideForm.notes}
                  onChange={(e) =>
                    setOverrideForm((f) =>
                      f ? { ...f, notes: e.target.value } : f
                    )
                  }
                  placeholder="Explain the reason for this override..."
                  required
                />
              </div>
              {overrideError && (
                <p className="col-span-2 text-sm text-destructive">{overrideError}</p>
              )}
              <DialogFooter className="col-span-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setOverriding(null);
                    setOverrideForm(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={overrideItem.isPending}>
                  {overrideItem.isPending ? "Saving..." : "Save Override"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
