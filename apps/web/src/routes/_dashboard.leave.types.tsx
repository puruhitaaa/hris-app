import { createFileRoute, redirect } from "@tanstack/react-router";
import * as React from "react";
import { PencilSimple, Plus } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import { Checkbox } from "@hris-app/ui/components/checkbox";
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
import { DataTable, type ColumnDef } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import {
  useCreateLeaveType,
  useLeaveTypes,
  useUpdateLeaveType,
} from "@/hooks/use-leave";
import { useAuth } from "@/hooks/use-auth";
import type { LeaveType } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/leave/types")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin" && user.role !== "hr")
      throw redirect({ to: "/" });
  },
  component: LeaveTypesPage,
});

type LeaveTypeForm = Omit<LeaveType, "id">;

const EMPTY_FORM: LeaveTypeForm = {
  name: "",
  code: "",
  accrual_rate: 0,
  max_balance: 0,
  carryover_allowed: false,
  max_carryover: 0,
  is_active: true,
};

function LeaveTypesPage() {
  const { user } = useAuth();
  const { data: types, isLoading } = useLeaveTypes();
  const createType = useCreateLeaveType();

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<LeaveType | null>(null);
  const [form, setForm] = React.useState<LeaveTypeForm>(EMPTY_FORM);
  const [error, setError] = React.useState<string | null>(null);

  const updateType = useUpdateLeaveType(editing?.id ?? "");

  const isAdmin = user?.role === "admin" || user?.role === "hr";

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (lt: LeaveType) => {
    setEditing(lt);
    setForm({
      name: lt.name,
      code: lt.code,
      accrual_rate: lt.accrual_rate,
      max_balance: lt.max_balance,
      carryover_allowed: lt.carryover_allowed,
      max_carryover: lt.max_carryover,
      is_active: lt.is_active,
    });
    setError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.name.trim() || !form.code.trim()) {
      setError("Name and code are required.");
      return;
    }
    try {
      if (editing) {
        await updateType.mutateAsync(form);
      } else {
        await createType.mutateAsync(form);
      }
      setDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save leave type");
    }
  };

  const columns: ColumnDef<LeaveType>[] = [
    { key: "name", header: "Name", accessor: (r) => r.name, sortKey: (r) => r.name },
    { key: "code", header: "Code", accessor: (r) => r.code },
    {
      key: "accrual_rate",
      header: "Accrual Rate",
      accessor: (r) => r.accrual_rate,
    },
    {
      key: "max_balance",
      header: "Max Balance",
      accessor: (r) => r.max_balance,
    },
    {
      key: "carryover_allowed",
      header: "Carryover",
      accessor: (r) => (r.carryover_allowed ? `Yes (max ${r.max_carryover})` : "No"),
    },
    {
      key: "is_active",
      header: "Status",
      accessor: (r) => (
        <StatusBadge status={r.is_active ? "active" : "inactive"} />
      ),
    },
    ...(isAdmin
      ? [
          {
            key: "actions",
            header: "",
            accessor: (row: LeaveType) => (
              <div className="flex justify-end">
                <Button size="sm" variant="ghost" onClick={() => openEdit(row)}>
                  <PencilSimple size={14} />
                </Button>
              </div>
            ),
            className: "w-16",
          } satisfies ColumnDef<LeaveType>,
        ]
      : []),
  ];

  const saving = createType.isPending || updateType.isPending;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Leave Types</h2>
        {isAdmin && (
          <Button size="sm" onClick={openCreate}>
            <Plus size={14} className="mr-1" />
            Add Type
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <DataTable
          data={types ?? []}
          columns={columns}
          searchable
          searchKeys={(r) => [r.name, r.code]}
          emptyMessage="No leave types found."
        />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Leave Type" : "Create Leave Type"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lt-name">Name *</Label>
              <Input
                id="lt-name"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lt-code">Code *</Label>
              <Input
                id="lt-code"
                value={form.code}
                onChange={(e) =>
                  setForm((f) => ({ ...f, code: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lt-accrual">Accrual Rate (days/period)</Label>
              <Input
                id="lt-accrual"
                type="number"
                step="0.5"
                min="0"
                value={form.accrual_rate}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    accrual_rate: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lt-max">Max Balance (days)</Label>
              <Input
                id="lt-max"
                type="number"
                min="0"
                value={form.max_balance}
                onChange={(e) =>
                  setForm((f) => ({ ...f, max_balance: Number(e.target.value) }))
                }
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="lt-carryover"
                checked={form.carryover_allowed}
                onCheckedChange={(c) =>
                  setForm((f) => ({ ...f, carryover_allowed: !!c }))
                }
              />
              <Label htmlFor="lt-carryover">Carryover Allowed</Label>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lt-max-carry">Max Carryover (days)</Label>
              <Input
                id="lt-max-carry"
                type="number"
                min="0"
                value={form.max_carryover}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    max_carryover: Number(e.target.value),
                  }))
                }
                disabled={!form.carryover_allowed}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="lt-active"
                checked={form.is_active}
                onCheckedChange={(c) =>
                  setForm((f) => ({ ...f, is_active: !!c }))
                }
              />
              <Label htmlFor="lt-active">Active</Label>
            </div>

            {error && (
              <p className="md:col-span-2 text-sm text-destructive">{error}</p>
            )}
            <DialogFooter className="md:col-span-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
