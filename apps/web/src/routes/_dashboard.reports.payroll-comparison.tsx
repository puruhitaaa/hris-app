import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { TrendDown, TrendUp } from "@phosphor-icons/react";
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
  TableHead,
  TableHeader,
  TableRow,
} from "@hris-app/ui/components/table";
import { cn } from "@hris-app/ui/lib/utils";
import { usePayrollRuns } from "@/hooks/use-payroll";
import { usePayrollComparison } from "@/hooks/use-reports";

export const Route = createFileRoute("/_dashboard/reports/payroll-comparison")({
  component: PayrollComparisonPage,
});

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n);
}

function formatPercentage(n: number) {
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

function DeltaIndicator({
  delta,
  invert = false,
}: {
  delta: { amount: number; percentage: number };
  invert?: boolean;
}) {
  const isPositive = delta.amount > 0;
  // For costs (gross, deductions, net), positive change might be bad (higher cost)
  // invert flips the color logic
  const isGood = invert ? !isPositive : isPositive;
  const color = isGood ? "text-emerald-500" : "text-red-500";
  const Icon = isPositive ? TrendUp : TrendDown;

  return (
    <div className={cn("flex items-center justify-end gap-1", color)}>
      <Icon size={14} />
      <span className="font-medium">{formatCurrency(Math.abs(delta.amount))}</span>
      <span className="text-xs">({formatPercentage(delta.percentage)})</span>
    </div>
  );
}

function PayrollComparisonPage() {
  const { data: runs, isLoading: runsLoading } = usePayrollRuns();
  const [period1, setPeriod1] = React.useState("");
  const [period2, setPeriod2] = React.useState("");

  // Default to two most recent runs
  React.useEffect(() => {
    if (runs && runs.length >= 2 && !period1 && !period2) {
      setPeriod1(runs[1].id); // older period
      setPeriod2(runs[0].id); // newer period
    }
  }, [runs, period1, period2]);

  const { data: comparison, isLoading } = usePayrollComparison(period1, period2);

  const metrics = React.useMemo(() => {
    if (!comparison) return [];
    return [
      {
        label: "Headcount",
        period1: comparison.period1.headcount,
        period2: comparison.period2.headcount,
        delta: comparison.deltas.headcount,
        format: (n: number) => String(n),
        invert: false,
      },
      {
        label: "Total Gross",
        period1: comparison.period1.total_gross,
        period2: comparison.period2.total_gross,
        delta: comparison.deltas.gross,
        format: formatCurrency,
        invert: false,
      },
      {
        label: "Total Deductions",
        period1: comparison.period1.total_deductions,
        period2: comparison.period2.total_deductions,
        delta: comparison.deltas.deductions,
        format: formatCurrency,
        invert: true, // higher deductions is worse for employees
      },
      {
        label: "Total Net",
        period1: comparison.period1.total_net,
        period2: comparison.period2.total_net,
        delta: comparison.deltas.net,
        format: formatCurrency,
        invert: false,
      },
    ];
  }, [comparison]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-lg font-medium">Period Comparison</h2>
        <p className="text-sm text-muted-foreground">
          Compare payroll metrics between two periods
        </p>
      </div>

      {/* Period selectors */}
      <div className="flex items-center gap-2">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Period 1 (Baseline)</label>
          <Select
            value={period1}
            onValueChange={(v) => setPeriod1(v as string)}
            disabled={runsLoading}
          >
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Select period" />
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

        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Period 2 (Comparison)</label>
          <Select
            value={period2}
            onValueChange={(v) => setPeriod2(v as string)}
            disabled={runsLoading}
          >
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Select period" />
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
      </div>

      {/* Comparison table */}
      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !comparison ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-center text-sm text-muted-foreground">
              Select two periods to compare
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              {comparison.period1.start} → {comparison.period1.end} vs{" "}
              {comparison.period2.start} → {comparison.period2.end}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead className="text-right">Period 1</TableHead>
                    <TableHead className="text-right">Period 2</TableHead>
                    <TableHead className="text-right">Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {metrics.map((m) => (
                    <TableRow
                      key={m.label}
                      className={cn(
                        Math.abs(m.delta.percentage) > 10 && "bg-amber-500/5"
                      )}
                    >
                      <TableCell className="font-medium">{m.label}</TableCell>
                      <TableCell className="text-right">
                        {m.format(m.period1)}
                      </TableCell>
                      <TableCell className="text-right">
                        {m.format(m.period2)}
                      </TableCell>
                      <TableCell className="text-right">
                        <DeltaIndicator delta={m.delta} invert={m.invert} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Rows highlighted in amber show changes greater than 10%
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
