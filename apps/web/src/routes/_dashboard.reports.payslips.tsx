import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { FileText } from "@phosphor-icons/react";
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
import { usePayslips } from "@/hooks/use-reports";
import type { PayslipListItem } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/reports/payslips")({
  component: PayslipsPage,
});

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n);
}

function PayslipsPage() {
  const navigate = useNavigate();
  const { data: runs, isLoading: runsLoading } = usePayrollRuns();
  const [periodId, setPeriodId] = React.useState("");

  // Default to most recent run
  React.useEffect(() => {
    if (!periodId && runs && runs.length > 0) {
      setPeriodId(runs[0].id);
    }
  }, [runs, periodId]);

  const { data: payslips, isLoading: slipsLoading } = usePayslips(periodId);

  const columns: ColumnDef<PayslipListItem>[] = [
    {
      key: "employee",
      header: "Employee",
      accessor: (r) => (
        <div>
          <p className="font-medium">{r.employee_name}</p>
          <p className="text-xs text-muted-foreground">{r.employee_number}</p>
        </div>
      ),
    },
    {
      key: "department",
      header: "Department",
      accessor: (r) => r.department ?? "—",
    },
    {
      key: "net_pay",
      header: "Net Pay",
      accessor: (r) => formatCurrency(r.net_pay),
      sortKey: (r) => r.net_pay,
    },
    {
      key: "status",
      header: "Status",
      accessor: (r) => <StatusBadge status={r.status} />,
      sortKey: (r) => r.status,
    },
    {
      key: "actions",
      header: "",
      accessor: (r) => (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            navigate({
              to: `/reports/payslip/${r.employee_id}?period=${periodId}` as string,
            })
          }
        >
          <FileText size={14} />
        </Button>
      ),
      className: "w-16",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Payslips</h2>
        <Button size="sm" disabled>
          Generate All Payslips
        </Button>
      </div>

      {/* Period selector */}
      <div className="flex items-center gap-2">
        <Select
          value={periodId}
          onValueChange={(v) => setPeriodId(v as string)}
          disabled={runsLoading}
        >
          <SelectTrigger className="w-64">
            <SelectValue placeholder="Select pay period" />
          </SelectTrigger>
          <SelectContent>
            {(runs ?? []).map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.period_start} → {r.period_end}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {slipsLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        <DataTable
          data={payslips ?? []}
          columns={columns}
          searchable
          searchKeys={(r) => [r.employee_name, r.employee_number]}
          emptyMessage="No payslips found for this period."
        />
      )}
    </div>
  );
}
