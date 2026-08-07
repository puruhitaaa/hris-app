import { createFileRoute, useParams, useSearch } from "@tanstack/react-router";
import * as React from "react";
import { Printer } from "@phosphor-icons/react";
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
import { Separator } from "@hris-app/ui/components/separator";
import { usePayrollRuns } from "@/hooks/use-payroll";
import { usePayslip } from "@/hooks/use-reports";

export const Route = createFileRoute("/_dashboard/reports/payslip/$employeeId")({
  component: PayslipDetailPage,
});

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n);
}

function PayslipDetailPage() {
  const { employeeId } = useParams({
    from: "/_dashboard/reports/payslip/$employeeId",
  });
  const search = useSearch({ strict: false }) as { period?: string };

  const { data: runs } = usePayrollRuns();
  const [periodId, setPeriodId] = React.useState(search.period ?? "");

  // Sync period from URL if available
  React.useEffect(() => {
    if (search.period) setPeriodId(search.period);
  }, [search.period]);

  // Default to most recent run
  React.useEffect(() => {
    if (!periodId && runs && runs.length > 0) {
      setPeriodId(runs[0].id);
    }
  }, [runs, periodId]);

  const { data: payslip, isLoading } = usePayslip(employeeId, periodId);

  const handlePrint = () => window.print();

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!payslip) {
    return (
      <p className="text-sm text-muted-foreground">
        Payslip not found. Select a valid period.
      </p>
    );
  }

  const earningsRows = [
    { label: "Base Salary", value: payslip.earnings.base_salary },
    { label: "Overtime Pay", value: payslip.earnings.overtime_pay },
    { label: "Shift Allowance", value: payslip.earnings.shift_allowance },
    { label: "Bonus", value: payslip.earnings.bonus },
    { label: "Other Earnings", value: payslip.earnings.other_earnings },
  ];

  const deductionRows = [
    { label: "Tax", value: payslip.deductions.tax },
    { label: "Social Security", value: payslip.deductions.social_security },
    { label: "Other Deductions", value: payslip.deductions.other_deductions },
  ];

  return (
    <div className="flex flex-col gap-4 print:gap-2">
      {/* Header */}
      <div className="flex items-center justify-between print:hidden">
        <div>
          <h2 className="font-heading text-lg font-medium">Payslip</h2>
          <p className="text-sm text-muted-foreground">
            {payslip.period.start} → {payslip.period.end}
          </p>
        </div>
        <div className="flex gap-2">
          <Select
            value={periodId}
            onValueChange={(v) => setPeriodId(v as string)}
          >
            <SelectTrigger className="w-56">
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
          <Button size="sm" variant="outline" onClick={handlePrint}>
            <Printer size={14} className="mr-1" />
            Print
          </Button>
        </div>
      </div>

      {/* Payslip document */}
      <div className="mx-auto w-full max-w-2xl print:max-w-none">
        <Card className="print:shadow-none print:border-0">
          <CardHeader className="border-b pb-4">
            <div className="flex items-start justify-between">
              <div>
                <CardTitle className="text-xl">{payslip.employee.name}</CardTitle>
                <p className="text-sm text-muted-foreground">
                  {payslip.employee.employee_number} · {payslip.employee.department}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Pay Period</p>
                <p className="text-sm font-medium">
                  {payslip.period.start} → {payslip.period.end}
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-6">
            <div className="grid grid-cols-2 gap-6">
              {/* Earnings */}
              <div>
                <h3 className="font-heading text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Earnings
                </h3>
                <div className="mt-2 flex flex-col gap-1.5">
                  {earningsRows.map(({ label, value }) => (
                    <div key={label} className="flex justify-between text-sm">
                      <span>{label}</span>
                      <span>{formatCurrency(value)}</span>
                    </div>
                  ))}
                  <Separator className="my-2" />
                  <div className="flex justify-between text-sm font-semibold">
                    <span>Total Earnings</span>
                    <span>{formatCurrency(payslip.earnings.total)}</span>
                  </div>
                </div>
              </div>

              {/* Deductions */}
              <div>
                <h3 className="font-heading text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Deductions
                </h3>
                <div className="mt-2 flex flex-col gap-1.5">
                  {deductionRows.map(({ label, value }) => (
                    <div key={label} className="flex justify-between text-sm">
                      <span>{label}</span>
                      <span>{formatCurrency(value)}</span>
                    </div>
                  ))}
                  <Separator className="my-2" />
                  <div className="flex justify-between text-sm font-semibold">
                    <span>Total Deductions</span>
                    <span>{formatCurrency(payslip.deductions.total)}</span>
                  </div>
                </div>
              </div>
            </div>

            <Separator className="my-6" />

            {/* Net Pay */}
            <div className="flex items-center justify-between rounded-lg bg-primary/10 p-4">
              <span className="font-heading text-lg font-semibold">Net Pay</span>
              <span className="font-heading text-2xl font-bold text-primary">
                {formatCurrency(payslip.net_pay)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
