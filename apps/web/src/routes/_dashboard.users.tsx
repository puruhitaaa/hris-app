import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { Plus, UserMinus, UserCheck } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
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
import { StatusBadge } from "@/components/status-badge";
import {
  useUpdateUserRole,
  useUpdateUserStatus,
  useUsers,
} from "@/hooks/use-users";
import type { AppUser } from "@/lib/types";
import type { UserRole } from "@/lib/auth";

export const Route = createFileRoute("/_dashboard/users")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin") throw redirect({ to: "/" });
  },
  component: UsersPage,
});

const ROLES: UserRole[] = ["admin", "hr", "manager", "employee"];

function UsersPage() {
  const navigate = useNavigate();
  const { data: users, isLoading } = useUsers();
  const updateRole = useUpdateUserRole();
  const updateStatus = useUpdateUserStatus();

  const [toggling, setToggling] = React.useState<AppUser | null>(null);

  const columns: ColumnDef<AppUser>[] = [
    {
      key: "name",
      header: "Name",
      accessor: (row) => row.name ?? "—",
      sortKey: (row) => row.name ?? "",
    },
    {
      key: "email",
      header: "Email",
      accessor: (row) => row.email,
      sortKey: (row) => row.email,
    },
    {
      key: "role",
      header: "Role",
      accessor: (row) => (
        <Select
          value={row.role}
          onValueChange={(v) =>
            updateRole.mutate({ id: row.id, role: v as UserRole })
          }
        >
          <SelectTrigger className="h-7 w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                <span className="capitalize">{r}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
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
            title={row.is_active ? "Deactivate" : "Activate"}
            onClick={() => setToggling(row)}
          >
            {row.is_active ? (
              <UserMinus size={14} className="text-red-500" />
            ) : (
              <UserCheck size={14} className="text-emerald-500" />
            )}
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
          <h1 className="font-heading text-xl font-semibold">Users</h1>
          <p className="text-sm text-muted-foreground">
            Manage user accounts and roles
          </p>
        </div>
        <Button size="sm" onClick={() => navigate({ to: "/users/new" })}>
          <Plus size={14} className="mr-1" />
          Add User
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
          data={users ?? []}
          columns={columns}
          searchable
          searchKeys={(row) => [row.name ?? "", row.email, row.role]}
          emptyMessage="No users found."
        />
      )}

      <ConfirmDialog
        open={!!toggling}
        onOpenChange={(open) => !open && setToggling(null)}
        title={toggling?.is_active ? "Deactivate User" : "Activate User"}
        description={`Are you sure you want to ${toggling?.is_active ? "deactivate" : "activate"} ${toggling?.email}?`}
        confirmLabel={toggling?.is_active ? "Deactivate" : "Activate"}
        destructive={toggling?.is_active}
        onConfirm={async () => {
          if (toggling) {
            await updateStatus.mutateAsync({
              id: toggling.id,
              is_active: !toggling.is_active,
            });
          }
        }}
      />
    </div>
  );
}
