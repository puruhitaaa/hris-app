import { createFileRoute, redirect } from "@tanstack/react-router";
import * as React from "react";
import { Check, Plus, X } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hris-app/ui/components/dialog";
import { Input } from "@hris-app/ui/components/input";
import { Label } from "@hris-app/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { Textarea } from "@hris-app/ui/components/textarea";
import { DataTable, type ColumnDef } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { useAuth } from "@/hooks/use-auth";
import {
  useApproveCorrection,
  useCorrectionRequests,
  useMyAttendance,
  useRejectCorrection,
  useSubmitCorrection,
} from "@/hooks/use-attendance";
import type { AttendanceCorrection } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/attendance/corrections")({
  beforeLoad: () => {
    const token = localStorage.getItem("hris_access_token");
    if (!token) throw redirect({ to: "/login" });
  },
  component: CorrectionsPage,
});

function CorrectionsPage() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = React.useState("all");
  const canApprove =
    user?.role === "admin" || user?.role === "hr" || user?.role === "manager";

  const { data: corrections, isLoading } = useCorrectionRequests({
    status: statusFilter === "all" ? undefined : statusFilter,
  });

  const { data: myRecords } = useMyAttendance({});
  const submitCorrection = useSubmitCorrection();
  const approveCorrection = useApproveCorrection();
  const rejectCorrection = useRejectCorrection();

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [reviewDialog, setReviewDialog] = React.useState<{
    action: "approve" | "reject";
    correction: AttendanceCorrection;
  } | null>(null);
  const [reviewComment, setReviewComment] = React.useState("");
  const [form, setForm] = React.useState({
    attendance_record_id: "",
    requested_clock_in: "",
    requested_clock_out: "",
    reason: "",
  });
  const [error, setError] = React.useState<string | null>(null);

  const openCreate = () => {
    setForm({
      attendance_record_id: "",
      requested_clock_in: "",
      requested_clock_out: "",
      reason: "",
    });
    setError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.attendance_record_id || !form.reason.trim()) {
      setError("Record and reason are required.");
      return;
    }
    try {
      await submitCorrection.mutateAsync({
        attendance_record_id: form.attendance_record_id,
        requested_clock_in: form.requested_clock_in || undefined,
        requested_clock_out: form.requested_clock_out || undefined,
        reason: form.reason,
      });
      setDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit correction");
    }
  };

  const handleReview = async () => {
    if (!reviewDialog) return;
    if (reviewDialog.action === "approve") {
      await approveCorrection.mutateAsync({
        id: reviewDialog.correction.id,
        comment: reviewComment || undefined,
      });
    } else {
      await rejectCorrection.mutateAsync({
        id: reviewDialog.correction.id,
        comment: reviewComment || undefined,
      });
    }
    setReviewDialog(null);
    setReviewComment("");
  };

  const columns: ColumnDef<AttendanceCorrection>[] = [
    {
      key: "employee",
      header: "Employee",
      accessor: (r) => r.employee_name ?? r.requested_by,
    },
    {
      key: "original",
      header: "Original",
      accessor: (r) => (
        <span className="text-xs text-muted-foreground">
          {r.original_clock_in ?? "—"} → {r.original_clock_out ?? "—"}
        </span>
      ),
    },
    {
      key: "requested",
      header: "Requested",
      accessor: (r) => (
        <span className="text-xs">
          {r.requested_clock_in ?? "—"} → {r.requested_clock_out ?? "—"}
        </span>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      accessor: (r) => (
        <span className="line-clamp-1 max-w-40 text-xs">{r.reason}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      accessor: (r) => <StatusBadge status={r.status} />,
      sortKey: (r) => r.status,
    },
    ...(canApprove
      ? [
          {
            key: "actions",
            header: "",
            accessor: (row: AttendanceCorrection) =>
              row.status === "pending" ? (
                <div className="flex justify-end gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Approve"
                    onClick={() =>
                      setReviewDialog({ action: "approve", correction: row })
                    }
                  >
                    <Check size={14} className="text-emerald-500" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Reject"
                    onClick={() =>
                      setReviewDialog({ action: "reject", correction: row })
                    }
                  >
                    <X size={14} className="text-red-500" />
                  </Button>
                </div>
              ) : null,
            className: "w-24",
          } satisfies ColumnDef<AttendanceCorrection>,
        ]
      : []),
  ];

  const saving = submitCorrection.isPending;
  const reviewing = approveCorrection.isPending || rejectCorrection.isPending;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Correction Requests</h2>
        <Button size="sm" onClick={openCreate}>
          <Plus size={14} className="mr-1" />
          New Correction
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as string)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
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
          data={corrections ?? []}
          columns={columns}
          searchable
          searchKeys={(r) => [r.employee_name ?? "", r.reason]}
          emptyMessage="No correction requests found."
        />
      )}

      {/* Submit Correction Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit Correction Request</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label>Attendance Record *</Label>
              <Select
                value={form.attendance_record_id}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, attendance_record_id: v as string }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select record" />
                </SelectTrigger>
                <SelectContent>
                  {(myRecords ?? []).map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.attendance_date} — {r.status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="req-in">Requested Clock In</Label>
                <Input
                  id="req-in"
                  type="time"
                  value={form.requested_clock_in}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, requested_clock_in: e.target.value }))
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="req-out">Requested Clock Out</Label>
                <Input
                  id="req-out"
                  type="time"
                  value={form.requested_clock_out}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, requested_clock_out: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reason">Reason *</Label>
              <Textarea
                id="reason"
                value={form.reason}
                onChange={(e) =>
                  setForm((f) => ({ ...f, reason: e.target.value }))
                }
                placeholder="Explain why the correction is needed..."
                required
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
              <Button type="submit" disabled={saving}>
                {saving ? "Submitting..." : "Submit"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Review Dialog */}
      <Dialog
        open={!!reviewDialog}
        onOpenChange={(open) => {
          if (!open) {
            setReviewDialog(null);
            setReviewComment("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reviewDialog?.action === "approve" ? "Approve" : "Reject"} Correction
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {reviewDialog?.action === "approve" ? "Approve" : "Reject"} correction
              for {reviewDialog?.correction.employee_name ?? reviewDialog?.correction.requested_by}?
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="review-comment">Comment (optional)</Label>
              <Textarea
                id="review-comment"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Add a comment..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setReviewDialog(null);
                setReviewComment("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant={reviewDialog?.action === "reject" ? "destructive" : "default"}
              onClick={handleReview}
              disabled={reviewing}
            >
              {reviewing
                ? "Processing..."
                : reviewDialog?.action === "approve"
                  ? "Approve"
                  : "Reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
