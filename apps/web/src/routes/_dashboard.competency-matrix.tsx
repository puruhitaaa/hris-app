import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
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
import { useCompetencyMatrix } from "@/hooks/use-competencies";
import { useEmployees } from "@/hooks/use-employees";

export const Route = createFileRoute("/_dashboard/competency-matrix")({
  component: CompetencyMatrixPage,
});

const LEVEL_COLORS = [
  "bg-zinc-500/20 text-zinc-400",
  "bg-red-500/20 text-red-400",
  "bg-amber-500/20 text-amber-400",
  "bg-blue-500/20 text-blue-400",
  "bg-emerald-500/20 text-emerald-400",
];

function LevelBadge({ level }: { level: number | null }) {
  const l = level ?? 0;
  return (
    <span
      className={cn(
        "inline-flex h-5 w-8 items-center justify-center rounded text-[0.625rem] font-medium",
        LEVEL_COLORS[Math.min(l, LEVEL_COLORS.length - 1)]
      )}
    >
      {level ?? "—"}
    </span>
  );
}

function CompetencyMatrixPage() {
  const [department, setDepartment] = React.useState<string>("all");
  const [employeeId, setEmployeeId] = React.useState<string>("all");

  const { data: matrix, isLoading } = useCompetencyMatrix({
    department: department === "all" ? undefined : department,
    employee_id: employeeId === "all" ? undefined : employeeId,
  });
  const { data: employees } = useEmployees();

  const departments = React.useMemo(() => {
    const set = new Set<string>();
    for (const e of employees ?? []) {
      if (e.department) set.add(e.department);
    }
    return Array.from(set).sort();
  }, [employees]);

  const competencyNames = React.useMemo(() => {
    const names = new Set<string>();
    for (const row of matrix ?? []) {
      for (const c of row.competencies) {
        names.add(c.competency_name);
      }
    }
    return Array.from(names).sort();
  }, [matrix]);

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-xl font-semibold">
          Competency Matrix
        </h1>
        <p className="text-sm text-muted-foreground">
          Employee competency levels overview
        </p>
      </div>

      <div className="flex items-center gap-2">
        <Select
          value={department}
          onValueChange={(v) => setDepartment(v as string)}
        >
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Department" />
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
        <Select
          value={employeeId}
          onValueChange={(v) => setEmployeeId(v as string)}
        >
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Employee" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Employees</SelectItem>
            {(employees ?? []).map((e) => (
              <SelectItem key={e.id} value={e.id}>
                {e.first_name} {e.last_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Matrix</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {isLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (matrix ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No matrix data available.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 bg-card">
                    Employee
                  </TableHead>
                  {competencyNames.map((name) => (
                    <TableHead key={name} className="text-center">
                      {name}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {(matrix ?? []).map((row) => (
                  <TableRow key={row.employee_id}>
                    <TableCell className="sticky left-0 bg-card font-medium">
                      <div>
                        <p>{row.employee_name}</p>
                        {row.department && (
                          <p className="text-xs text-muted-foreground">
                            {row.department}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    {competencyNames.map((name) => {
                      const comp = row.competencies.find(
                        (c) => c.competency_name === name
                      );
                      return (
                        <TableCell key={name} className="text-center">
                          <LevelBadge level={comp?.level ?? null} />
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
