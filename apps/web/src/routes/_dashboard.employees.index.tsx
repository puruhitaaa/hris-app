import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { Plus } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { DataTable, type ColumnDef } from "@/components/data-table";
import { SearchInput } from "@/components/search-input";
import { StatusBadge } from "@/components/status-badge";
import { useEmployees } from "@/hooks/use-employees";
import { useAuth } from "@/hooks/use-auth";
import type { Employee } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/employees/")({
  component: EmployeeListPage,
});

function EmployeeListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<string>("active");

  const { data: employees, isLoading } = useEmployees({
    search: search || undefined,
    status: status === "all" ? undefined : status,
  });

  const canManage = user?.role === "admin" || user?.role === "hr";

  const columns: ColumnDef<Employee>[] = [
    {
      key: "employee_number",
      header: "Employee #",
      accessor: (row) => row.employee_number,
      sortKey: (row) => row.employee_number,
    },
    {
      key: "name",
      header: "Name",
      accessor: (row) => `${row.first_name} ${row.last_name}`,
      sortKey: (row) => `${row.first_name} ${row.last_name}`,
    },
    {
      key: "email",
      header: "Email",
      accessor: (row) => row.email,
      sortKey: (row) => row.email,
    },
    {
      key: "department",
      header: "Department",
      accessor: (row) => row.department ?? "—",
    },
    {
      key: "status",
      header: "Status",
      accessor: (row) => <StatusBadge status={row.status} />,
      sortKey: (row) => row.status,
    },
    {
      key: "hire_date",
      header: "Hire Date",
      accessor: (row) => row.hire_date,
      sortKey: (row) => row.hire_date,
    },
  ];

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold">Employees</h1>
          <p className="text-sm text-muted-foreground">
            Manage employee master data
          </p>
        </div>
        {canManage && (
          <Button
            size="sm"
            onClick={() => navigate({ to: "/employees/new" })}
          >
            <Plus size={14} className="mr-1" />
            Add Employee
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <SearchInput
          onSearch={setSearch}
          placeholder="Search name or employee #"
          className="w-64"
        />
        <Select value={status} onValueChange={(v) => setStatus(v as string)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
            <SelectItem value="terminated">Terminated</SelectItem>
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
          data={employees ?? []}
          columns={columns}
          searchable={false}
          emptyMessage="No employees found."
          toolbar={undefined}
        />
      )}
    </div>
  );
}
