import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { Button } from "@hris-app/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import { Checkbox } from "@hris-app/ui/components/checkbox";
import { Input } from "@hris-app/ui/components/input";
import { Label } from "@hris-app/ui/components/label";
import { useCreateShiftPattern } from "@/hooks/use-shifts";
import type { ShiftPatternPayload } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/shifts/new")({
  component: ShiftNewPage,
});

function ShiftNewPage() {
  const navigate = useNavigate();
  const create = useCreateShiftPattern();
  const [form, setForm] = React.useState<ShiftPatternPayload>({
    name: "",
    start_time: "",
    end_time: "",
    is_active: true,
  });
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.name.trim() || !form.start_time || !form.end_time) {
      setError("Name, start time, and end time are required.");
      return;
    }
    try {
      await create.mutateAsync(form);
      navigate({ to: "/shifts" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create shift");
    }
  };

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="font-heading text-xl font-semibold">Add Shift Pattern</h1>
      <Card>
        <CardHeader>
          <CardTitle>Shift Details</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex max-w-md flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="start_time">Start Time *</Label>
              <Input
                id="start_time"
                type="time"
                value={form.start_time}
                onChange={(e) =>
                  setForm((f) => ({ ...f, start_time: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="end_time">End Time *</Label>
              <Input
                id="end_time"
                type="time"
                value={form.end_time}
                onChange={(e) =>
                  setForm((f) => ({ ...f, end_time: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="is_active"
                checked={form.is_active}
                onCheckedChange={(checked) =>
                  setForm((f) => ({ ...f, is_active: !!checked }))
                }
              />
              <Label htmlFor="is_active">Active</Label>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex gap-2">
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Creating..." : "Create Pattern"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate({ to: "/shifts" })}
              >
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
