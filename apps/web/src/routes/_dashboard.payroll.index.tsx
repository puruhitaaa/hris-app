import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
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
import { StatusBadge } from "@/components/status-badge";
import { usePayrollRuns } from "@/hooks/use-payroll";
import type { PayrollRun } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/payroll/")({
  beforeLoad: () => {
    const userStr = localStorage.getItem("hris_user");
    if (!userStr) throw redirect({ to: "/login" });
    const user = JSON.parse(userStr);
    if (user.role !== "admin" && user.role !== "hr")
      throw redirect({ to: "/" });
  },
  component: PayrollRunsPage,
});

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n);
}

function PayrollRunsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = React.useState("all");

  const { data: runs, isLoading } = usePayrollRuns({
    status: statusFilter === "all" ? undefined : statusFilter,
  });

  const columns: ColumnDef<PayrollRun>[] = [
    {
      key: "period",
      header: "Period",
      accessor: (r) => (
        <span>
          {r.period_start} → {r.period_end}
        </span>
      ),
      sortKey: (r) => r.period_start,
    },
    {
      key: "status",
      header: "Status",
      accessor: (r) => <StatusBadge status={r.status} />,
      sortKey: (r) => r.status,
    },
    {
      key: "total_employees",
      header: "Employees",
      accessor: (r) => r.total_employees,
      sortKey: (r) => r.total_employees,
    },
    {
      key: "total_gross",
      header: "Gross",
      accessor: (r) => formatCurrency(r.total_gross),
      sortKey: (r) => r.total_gross,
    },
    {
      key: "total_net",
      header: "Net",
      accessor: (r) => formatCurrency(r.total_net),
      sortKey: (r) => r.total_net,
    },
    {
      key: "actions",
      header: "",
      accessor: (r) => (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            navigate({ to: `/payroll/runs/${r.id}` as string })
          }
        >
          View
        </Button>
      ),
      className: "w-16",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Payroll Runs</h2>
        <Button
          size="sm"
          onClick={() => navigate({ to: "/payroll/runs/new" })}
        >
          <Plus size={14} className="mr-1" />
          Initiate Payroll Run
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as string)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="processing">Processing</SelectItem>
            <SelectItem value="pending_approval">Pending Approval</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="locked">Locked</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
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
          data={runs ?? []}
          columns={columns}
          searchable
          searchKeys={(r) => [r.period_start, r.period_end, r.status]}
          emptyMessage="No payroll runs found."
        />
      )}
    </div>
  );
}
