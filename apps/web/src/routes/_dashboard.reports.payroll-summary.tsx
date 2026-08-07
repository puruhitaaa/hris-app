import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@hris-app/ui/components/table";
import { usePayrollRuns } from "@/hooks/use-payroll";
import { usePayrollSummary } from "@/hooks/use-reports";

export const Route = createFileRoute("/_dashboard/reports/payroll-summary")({
  component: PayrollSummaryPage,
});

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n);
}

function PayrollSummaryPage() {
  const { data: runs, isLoading: runsLoading } = usePayrollRuns();
  const [periodId, setPeriodId] = React.useState("");
  const [dept, setDept] = React.useState("all");

  // Default to most recent run
  React.useEffect(() => {
    if (!periodId && runs && runs.length > 0) {
      setPeriodId(runs[0].id);
    }
  }, [runs, periodId]);

  const { data: rows, isLoading } = usePayrollSummary(
    periodId,
    dept === "all" ? undefined : dept
  );

  // Extract unique departments from rows for filter
  const departments = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of rows ?? []) {
      set.add(r.department);
    }
    return Array.from(set).sort();
  }, [rows]);

  const totals = React.useMemo(() => {
    const t = {
      headcount: 0,
      total_gross: 0,
      total_deductions: 0,
      total_net: 0,
      average: 0,
    };
    for (const r of rows ?? []) {
      t.headcount += r.headcount;
      t.total_gross += r.total_gross;
      t.total_deductions += r.total_deductions;
      t.total_net += r.total_net;
    }
    t.average = t.headcount > 0 ? t.total_net / t.headcount : 0;
    return t;
  }, [rows]);

  const handleExport = () => {
    // ponytail: CSV export placeholder; wire to useExportReport when backend
    // export endpoint is implemented.
    alert("CSV export will be available in a future update.");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Payroll Summary</h2>
        <Button size="sm" variant="outline" onClick={handleExport}>
          <DownloadSimple size={14} className="mr-1" />
          Export CSV
        </Button>
      </div>

      {/* Filters */}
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

        <Select value={dept} onValueChange={(v) => setDept(v as string)}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All Departments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Departments</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Summary by Department</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right">Headcount</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Deductions</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead className="text-right">Average</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(rows ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="h-24 text-center text-muted-foreground"
                      >
                        No summary data found for this period.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (rows ?? []).map((r) => (
                      <TableRow key={r.department}>
                        <TableCell className="font-medium">
                          {r.department}
                        </TableCell>
                        <TableCell className="text-right">
                          {r.headcount}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(r.total_gross)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(r.total_deductions)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(r.total_net)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(r.average)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
                {(rows ?? []).length > 0 && (
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">
                        Grand Total
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {totals.headcount}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {formatCurrency(totals.total_gross)}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {formatCurrency(totals.total_deductions)}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {formatCurrency(totals.total_net)}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {formatCurrency(totals.average)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
