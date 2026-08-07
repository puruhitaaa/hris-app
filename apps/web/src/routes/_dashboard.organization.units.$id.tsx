import { createFileRoute, useParams } from "@tanstack/react-router";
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
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { DataTable, type ColumnDef } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import {
  useOrgUnit,
  useOrgUnitMembers,
  useOrgUnits,
  useUpdateOrgUnit,
} from "@/hooks/use-org";
import type { Employee, OrgUnitPayload } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/organization/units/$id")({
  component: OrgUnitDetailPage,
});

function OrgUnitDetailPage() {
  const { id } = useParams({ from: "/_dashboard/organization/units/$id" });
  const { data: unit, isLoading } = useOrgUnit(id);
  const { data: units } = useOrgUnits();
  const { data: members, isLoading: membersLoading } = useOrgUnitMembers(id);
  const updateUnit = useUpdateOrgUnit(id);

  const [editing, setEditing] = React.useState(false);
  const [form, setForm] = React.useState<OrgUnitPayload>({
    name: "",
    code: "",
    parent_id: null,
    manager_id: null,
  });
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (unit && !editing) {
      setForm({
        name: unit.name,
        code: unit.code ?? "",
        parent_id: unit.parent_id ?? null,
        manager_id: unit.manager_id ?? null,
      });
    }
  }, [unit, editing]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!unit) {
    return (
      <div className="p-6">
        <p className="text-sm text-muted-foreground">Org unit not found.</p>
      </div>
    );
  }

  const memberColumns: ColumnDef<Employee>[] = [
    {
      key: "employee_number",
      header: "Employee #",
      accessor: (row) => row.employee_number,
    },
    {
      key: "name",
      header: "Name",
      accessor: (row) => `${row.first_name} ${row.last_name}`,
    },
    {
      key: "email",
      header: "Email",
      accessor: (row) => row.email,
    },
    {
      key: "status",
      header: "Status",
      accessor: (row) => <StatusBadge status={row.status} />,
    },
  ];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await updateUnit.mutateAsync(form);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update unit");
    }
  };

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold">{unit.name}</h1>
          <p className="text-sm text-muted-foreground">
            {unit.code ? `Code: ${unit.code}` : "Organizational unit"}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setEditing((e) => !e)}
        >
          {editing ? "Cancel" : "Edit"}
        </Button>
      </div>

      {editing && (
        <Card>
          <CardHeader>
            <CardTitle>Edit Unit</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-name">Name *</Label>
                <Input
                  id="edit-name"
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-code">Code</Label>
                <Input
                  id="edit-code"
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
                    setForm((f) => ({
                      ...f,
                      parent_id: (v as string) || null,
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None (root)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None (root)</SelectItem>
                    {(units ?? [])
                      .filter((u) => u.id !== id)
                      .map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Manager</Label>
                <Select
                  value={form.manager_id ?? ""}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      manager_id: (v as string) || null,
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select manager" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None</SelectItem>
                    {(members ?? []).map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.first_name} {m.last_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {error && (
                <p className="md:col-span-2 text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="md:col-span-2">
                <Button type="submit" disabled={updateUnit.isPending}>
                  {updateUnit.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            Members{members ? ` (${members.length})` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {membersLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : (
            <DataTable
              data={members ?? []}
              columns={memberColumns}
              searchable
              searchKeys={(row) => [
                row.first_name,
                row.last_name,
                row.employee_number,
                row.email,
              ]}
              emptyMessage="No members in this unit."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
