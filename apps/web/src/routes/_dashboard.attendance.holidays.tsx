import { createFileRoute, redirect } from "@tanstack/react-router";
import * as React from "react";
import { Plus, Trash } from "@phosphor-icons/react";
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
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type ColumnDef } from "@/components/data-table";
import {
  useCreateHoliday,
  useDeleteHoliday,
  useHolidays,
} from "@/hooks/use-attendance";
import type { Holiday } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/attendance/holidays")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin" && user.role !== "hr")
      throw redirect({ to: "/" });
  },
  component: HolidaysPage,
});

const EMPTY_FORM = { name: "", holiday_date: "", is_recurring: false };

function HolidaysPage() {
  const { data: holidays, isLoading } = useHolidays();
  const createHoliday = useCreateHoliday();
  const deleteHoliday = useDeleteHoliday();

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Holiday | null>(null);
  const [form, setForm] = React.useState(EMPTY_FORM);
  const [error, setError] = React.useState<string | null>(null);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.name.trim() || !form.holiday_date) {
      setError("Name and date are required.");
      return;
    }
    try {
      await createHoliday.mutateAsync(form);
      setDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save holiday");
    }
  };

  const columns: ColumnDef<Holiday>[] = [
    {
      key: "name",
      header: "Name",
      accessor: (r) => r.name,
      sortKey: (r) => r.name,
    },
    {
      key: "holiday_date",
      header: "Date",
      accessor: (r) => r.holiday_date,
      sortKey: (r) => r.holiday_date,
    },
    {
      key: "is_recurring",
      header: "Recurring",
      accessor: (r) => (r.is_recurring ? "Yes" : "No"),
    },
    {
      key: "actions",
      header: "",
      accessor: (row) => (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            title="Delete"
            onClick={() => setDeleting(row)}
          >
            <Trash size={14} className="text-red-500" />
          </Button>
        </div>
      ),
      className: "w-16",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Holidays</h2>
        <Button size="sm" onClick={openCreate}>
          <Plus size={14} className="mr-1" />
          Add Holiday
        </Button>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <DataTable
          data={holidays ?? []}
          columns={columns}
          searchable
          searchKeys={(r) => [r.name]}
          emptyMessage="No holidays found."
        />
      )}

      {/* Create Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Holiday</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hol-name">Name *</Label>
              <Input
                id="hol-name"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hol-date">Date *</Label>
              <Input
                id="hol-date"
                type="date"
                value={form.holiday_date}
                onChange={(e) =>
                  setForm((f) => ({ ...f, holiday_date: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="hol-recurring"
                checked={form.is_recurring}
                onCheckedChange={(c) =>
                  setForm((f) => ({ ...f, is_recurring: !!c }))
                }
              />
              <Label htmlFor="hol-recurring">Recurring annually</Label>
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
              <Button type="submit" disabled={createHoliday.isPending}>
                {createHoliday.isPending ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete Holiday"
        description={`Delete "${deleting?.name}" on ${deleting?.holiday_date}?`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (deleting) await deleteHoliday.mutateAsync(deleting.id);
        }}
      />
    </div>
  );
}
