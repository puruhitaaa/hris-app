import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { Check, Plus } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hris-app/ui/components/dialog";
import { Input } from "@hris-app/ui/components/input";
import { Label } from "@hris-app/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { Textarea } from "@hris-app/ui/components/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type ColumnDef } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { useAuth } from "@/hooks/use-auth";
import { useEmployees } from "@/hooks/use-employees";
import {
  useApproveMovement,
  useCreateMovement,
  useMovements,
  type MovementPayload,
} from "@/hooks/use-payroll";
import type { EmployeeMovement } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/payroll/movements")({
  component: MovementsPage,
});

const MOVEMENT_TYPES = [
  "promotion",
  "demotion",
  "transfer",
  "salary_adjustment",
  "hire",
  "termination",
] as const;

function MovementsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "hr";

  const [typeFilter, setTypeFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");

  const { data: movements, isLoading } = useMovements({
    movement_type: typeFilter === "all" ? undefined : typeFilter,
    status: statusFilter === "all" ? undefined : statusFilter,
  });

  const { data: employees } = useEmployees({ status: "active" });
  const createMovement = useCreateMovement();
  const approveMovement = useApproveMovement();

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [approving, setApproving] = React.useState<EmployeeMovement | null>(null);
  const [form, setForm] = React.useState<{
    employee_id: string;
    movement_type: EmployeeMovement["movement_type"] | "";
    effective_date: string;
    key: string;
    value: string;
    reason: string;
  }>({
    employee_id: "",
    movement_type: "",
    effective_date: "",
    key: "",
    value: "",
    reason: "",
  });
  const [error, setError] = React.useState<string | null>(null);

  const openCreate = () => {
    setForm({
      employee_id: "",
      movement_type: "",
      effective_date: "",
      key: "",
      value: "",
      reason: "",
    });
    setError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.employee_id || !form.movement_type || !form.effective_date) {
      setError("Employee, type, and effective date are required.");
      return;
    }
    if (!form.key.trim() || !form.value.trim()) {
      setError("Field name and new value are required.");
      return;
    }
    const payload: MovementPayload = {
      employee_id: form.employee_id,
      movement_type: form.movement_type as EmployeeMovement["movement_type"],
      effective_date: form.effective_date,
      new_value: { [form.key]: form.value },
      reason: form.reason || undefined,
    };
    try {
      await createMovement.mutateAsync(payload);
      setDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record movement");
    }
  };

  const columns: ColumnDef<EmployeeMovement>[] = [
    {
      key: "employee",
      header: "Employee",
      accessor: (r) => r.employee_name ?? r.employee_id,
    },
    {
      key: "movement_type",
      header: "Type",
      accessor: (r) => (
        <span className="capitalize">{r.movement_type.replace(/_/g, " ")}</span>
      ),
      sortKey: (r) => r.movement_type,
    },
    {
      key: "effective_date",
      header: "Effective Date",
      accessor: (r) => r.effective_date,
      sortKey: (r) => r.effective_date,
    },
    {
      key: "old_value",
      header: "Old Value",
      accessor: (r) =>
        r.old_value ? (
          <pre className="max-w-40 truncate text-xs">
            {JSON.stringify(r.old_value)}
          </pre>
        ) : (
          "—"
        ),
    },
    {
      key: "new_value",
      header: "New Value",
      accessor: (r) => (
        <pre className="max-w-40 truncate text-xs">
          {JSON.stringify(r.new_value)}
        </pre>
      ),
    },
    {
      key: "status",
      header: "Status",
      accessor: (r) => <StatusBadge status={r.status} />,
      sortKey: (r) => r.status,
    },
    ...(isAdmin
      ? [
          {
            key: "actions",
            header: "",
            accessor: (row: EmployeeMovement) =>
              row.status === "pending" ? (
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Approve"
                    onClick={() => setApproving(row)}
                  >
                    <Check size={14} className="text-emerald-500" />
                  </Button>
                </div>
              ) : null,
            className: "w-16",
          } satisfies ColumnDef<EmployeeMovement>,
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Employee Movements</h2>
        {isAdmin && (
          <Button size="sm" onClick={openCreate}>
            <Plus size={14} className="mr-1" />
            Record Movement
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2">
        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as string)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {MOVEMENT_TYPES.map((t) => (
              <SelectItem key={t} value={t} className="capitalize">
                {t.replace(/_/g, " ")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as string)}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <DataTable
          data={movements ?? []}
          columns={columns}
          searchable
          searchKeys={(r) => [
            r.employee_name ?? "",
            r.movement_type,
            r.reason ?? "",
          ]}
          emptyMessage="No movements found."
        />
      )}

      {/* Record Movement Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Movement</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label>Employee *</Label>
              <Select
                value={form.employee_id}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, employee_id: v as string }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select employee" />
                </SelectTrigger>
                <SelectContent>
                  {(employees ?? []).map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.first_name} {emp.last_name} ({emp.employee_number})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>Movement Type *</Label>
                <Select
                  value={form.movement_type}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      movement_type: v as EmployeeMovement["movement_type"],
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {MOVEMENT_TYPES.map((t) => (
                      <SelectItem key={t} value={t} className="capitalize">
                        {t.replace(/_/g, " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mv-date">Effective Date *</Label>
                <Input
                  id="mv-date"
                  type="date"
                  value={form.effective_date}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, effective_date: e.target.value }))
                  }
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mv-key">Field Name *</Label>
                <Input
                  id="mv-key"
                  value={form.key}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, key: e.target.value }))
                  }
                  placeholder="e.g. position, salary"
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mv-value">New Value *</Label>
                <Input
                  id="mv-value"
                  value={form.value}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, value: e.target.value }))
                  }
                  placeholder="e.g. Senior Engineer"
                  required
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mv-reason">Reason</Label>
              <Textarea
                id="mv-reason"
                value={form.reason}
                onChange={(e) =>
                  setForm((f) => ({ ...f, reason: e.target.value }))
                }
                placeholder="Optional reason..."
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMovement.isPending}>
                {createMovement.isPending ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Approve Confirm */}
      <ConfirmDialog
        open={!!approving}
        onOpenChange={(open) => !open && setApproving(null)}
        title="Approve Movement"
        description={`Approve ${approving?.movement_type.replace(/_/g, " ")} for ${approving?.employee_name ?? approving?.employee_id}?`}
        confirmLabel="Approve"
        onConfirm={async () => {
          if (approving) await approveMovement.mutateAsync(approving.id);
        }}
      />
    </div>
  );
}
