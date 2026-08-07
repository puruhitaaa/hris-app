import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PencilSimple, Plus } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { DataTable, type ColumnDef } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { useShiftPatterns } from "@/hooks/use-shifts";
import type { ShiftPattern } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/shifts/")({
  component: ShiftPatternsPage,
});

function ShiftPatternsPage() {
  const navigate = useNavigate();
  const { data: patterns, isLoading } = useShiftPatterns();

  const columns: ColumnDef<ShiftPattern>[] = [
    {
      key: "name",
      header: "Name",
      accessor: (row) => row.name,
      sortKey: (row) => row.name,
    },
    {
      key: "start_time",
      header: "Start Time",
      accessor: (row) => row.start_time,
    },
    {
      key: "end_time",
      header: "End Time",
      accessor: (row) => row.end_time,
    },
    {
      key: "is_active",
      header: "Status",
      accessor: (row) => (
        <StatusBadge status={row.is_active ? "active" : "inactive"} />
      ),
      sortKey: (row) => (row.is_active ? 1 : 0),
    },
    {
      key: "actions",
      header: "",
      accessor: (row) => (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              navigate({ to: "/shifts/$id", params: { id: row.id } })
            }
          >
            <PencilSimple size={14} />
          </Button>
        </div>
      ),
      className: "w-16",
    },
  ];

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold">Shift Patterns</h1>
          <p className="text-sm text-muted-foreground">
            Manage shift schedules
          </p>
        </div>
        <Button size="sm" onClick={() => navigate({ to: "/shifts/new" })}>
          <Plus size={14} className="mr-1" />
          Add Pattern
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
          data={patterns ?? []}
          columns={columns}
          searchable
          searchKeys={(row) => [row.name]}
          emptyMessage="No shift patterns found."
        />
      )}
    </div>
  );
}
