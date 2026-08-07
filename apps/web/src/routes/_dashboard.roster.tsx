import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { Plus } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hris-app/ui/components/dialog";
import { Label } from "@hris-app/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import {
  DateRangePicker,
  type DateRange,
} from "@/components/date-range-picker";
import { useCreateRosterEntry, useShiftPatterns, useShiftRoster } from "@/hooks/use-shifts";
import { useEmployees } from "@/hooks/use-employees";
import type { RosterEntry } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/roster")({
  component: RosterPage,
});

function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function eachDay(range: DateRange): string[] {
  if (!range.from) { return [] };
  const start = range.from;
  const end = range.to ?? range.from;
  const days: string[] = [];
  const cur = new Date(start);
  while (cur <= end) {
    days.push(toISODate(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

function RosterPage() {
  const today = React.useMemo(() => new Date(), []);
  const weekLater = React.useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 6);
    return d;
  }, []);

  const [range, setRange] = React.useState<DateRange | undefined>({
    from: today,
    to: weekLater,
  });

  const rosterRange = {
    from: range?.from ? toISODate(range.from) : undefined,
    to: range?.to ? toISODate(range.to) : undefined,
  };

  const { data: entries, isLoading } = useShiftRoster(rosterRange);
  const { data: employees } = useEmployees();
  const { data: patterns } = useShiftPatterns();
  const createEntry = useCreateRosterEntry();

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    employee_id: "",
    shift_pattern_id: "",
    date: "",
  });
  const [error, setError] = React.useState<string | null>(null);

  const days = React.useMemo(() => (range ? eachDay(range) : []), [range]);

  const byDate = React.useMemo(() => {
    const map = new Map<string, RosterEntry[]>();
    for (const e of entries ?? []) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [entries]);

  const openCreate = (date?: string) => {
    setForm({
      employee_id: "",
      shift_pattern_id: "",
      date: date ?? (range?.from ? toISODate(range.from) : ""),
    });
    setError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.employee_id || !form.shift_pattern_id || !form.date) {
      setError("Employee, shift pattern, and date are required.");
      return;
    }
    try {
      await createEntry.mutateAsync(form);
      setDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create entry");
    }
  };

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold">Shift Roster</h1>
          <p className="text-sm text-muted-foreground">
            View and manage employee shift assignments
          </p>
        </div>
        <Button size="sm" onClick={() => openCreate()}>
          <Plus size={14} className="mr-1" />
          Add Entry
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <DateRangePicker value={range} onChange={setRange} />
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : days.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Select a date range to view the roster.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {days.map((day) => {
            const dayEntries = byDate.get(day) ?? [];
            const label = new Date(day + "T00:00:00").toLocaleDateString(
              "en-US",
              { weekday: "short", month: "short", day: "numeric" }
            );
            return (
              <div
                key={day}
                className="rounded-md border bg-card p-3 text-card-foreground"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium">{label}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openCreate(day)}
                  >
                    <Plus size={12} />
                  </Button>
                </div>
                {dayEntries.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No assignments
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {dayEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-md border bg-muted/50 px-2 py-1 text-xs"
                      >
                        <span className="font-medium">
                          {entry.employee_name ?? entry.employee_id}
                        </span>
                        <span className="ml-1 text-muted-foreground">
                          {entry.shift_pattern_name ?? entry.shift_pattern_id}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Roster Entry</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label>Employee *</Label>
              <Select
                value={form.employee_id}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, employee_id: v as string }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select employee" />
                </SelectTrigger>
                <SelectContent>
                  {(employees ?? []).map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.first_name} {emp.last_name} ({emp.employee_number})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Shift Pattern *</Label>
              <Select
                value={form.shift_pattern_id}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, shift_pattern_id: v as string }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select pattern" />
                </SelectTrigger>
                <SelectContent>
                  {(patterns ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({p.start_time}–{p.end_time})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="roster-date">Date *</Label>
              <input
                id="roster-date"
                type="date"
                value={form.date}
                onChange={(e) =>
                  setForm((f) => ({ ...f, date: e.target.value }))
                }
                required
                className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 py-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createEntry.isPending}>
                {createEntry.isPending ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
