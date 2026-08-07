import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { PencilSimple, Plus, Trash } from "@phosphor-icons/react";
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
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type ColumnDef } from "@/components/data-table";
import {
  useCreateOrgUnit,
  useDeleteOrgUnit,
  useOrgUnits,
  useUpdateOrgUnit,
} from "@/hooks/use-org";
import type { OrgUnit, OrgUnitPayload } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/organization/units")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin" && user.role !== "hr")
      throw redirect({ to: "/" });
  },
  component: OrgUnitsPage,
});

function OrgUnitsPage() {
  const navigate = useNavigate();
  const { data: units, isLoading } = useOrgUnits();
  const createUnit = useCreateOrgUnit();
  const deleteUnit = useDeleteOrgUnit();

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<OrgUnit | null>(null);
  const [deleting, setDeleting] = React.useState<OrgUnit | null>(null);
  const [form, setForm] = React.useState<OrgUnitPayload>({
    name: "",
    code: "",
    parent_id: null,
  });
  const [error, setError] = React.useState<string | null>(null);

  const updateUnit = useUpdateOrgUnit(editing?.id ?? "");

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", code: "", parent_id: null });
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (unit: OrgUnit) => {
    setEditing(unit);
    setForm({
      name: unit.name,
      code: unit.code ?? "",
      parent_id: unit.parent_id ?? null,
    });
    setError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError("Name is required.");
      return;
    }
    try {
      if (editing) {
        await updateUnit.mutateAsync(form);
      } else {
        await createUnit.mutateAsync(form);
      }
      setDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save unit");
    }
  };

  const parentName = (id?: string | null) =>
    units?.find((u) => u.id === id)?.name ?? "—";

  const columns: ColumnDef<OrgUnit>[] = [
    {
      key: "name",
      header: "Name",
      accessor: (row) => (
        <button
          type="button"
          className="text-primary hover:underline"
          onClick={() =>
            navigate({
              to: "/organization/units/$id",
              params: { id: row.id },
            })
          }
        >
          {row.name}
        </button>
      ),
      sortKey: (row) => row.name,
    },
    {
      key: "code",
      header: "Code",
      accessor: (row) => row.code ?? "—",
    },
    {
      key: "parent",
      header: "Parent",
      accessor: (row) => parentName(row.parent_id),
    },
    {
      key: "headcount",
      header: "Headcount",
      accessor: (row) =>
        typeof row.headcount === "number" ? row.headcount : "—",
    },
    {
      key: "actions",
      header: "",
      accessor: (row) => (
        <div className="flex justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openEdit(row)}
          >
            <PencilSimple size={14} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setDeleting(row)}
          >
            <Trash size={14} />
          </Button>
        </div>
      ),
      className: "w-24",
    },
  ];

  const saving = createUnit.isPending || updateUnit.isPending;

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold">Org Units</h1>
          <p className="text-sm text-muted-foreground">
            Manage organizational units
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus size={14} className="mr-1" />
          Add Unit
        </Button>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <DataTable
          data={units ?? []}
          columns={columns}
          searchable
          searchKeys={(row) => [row.name, row.code ?? ""]}
          emptyMessage="No org units found."
        />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Org Unit" : "Create Org Unit"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-name">Name *</Label>
              <Input
                id="unit-name"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-code">Code</Label>
              <Input
                id="unit-code"
                value={form.code ?? ""}
                onChange={(e) =>
                  setForm((f) => ({ ...f, code: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Parent Unit</Label>
              <Select
                value={form.parent_id ?? ""}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, parent_id: (v as string) || null }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="None (root)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">None (root)</SelectItem>
                  {(units ?? [])
                    .filter((u) => u.id !== editing?.id)
                    .map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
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
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete Org Unit"
        description={`Are you sure you want to delete "${deleting?.name}"? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (deleting) await deleteUnit.mutateAsync(deleting.id);
        }}
      />
    </div>
  );
}
