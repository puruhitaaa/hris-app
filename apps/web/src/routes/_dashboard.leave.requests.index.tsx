import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { Check, Plus, X } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hris-app/ui/components/select";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type ColumnDef } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import {
  useApproveLeaveRequest,
  useLeaveRequests,
  useRejectLeaveRequest,
} from "@/hooks/use-leave";
import { useAuth } from "@/hooks/use-auth";
import type { LeaveRequest } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/leave/requests/")({
  component: LeaveRequestsIndex,
});

function LeaveRequestsIndex() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = React.useState<string>("all");

  const { data: requests, isLoading } = useLeaveRequests({
    status: status === "all" ? undefined : status,
  });

  const approve = useApproveLeaveRequest();
  const reject = useRejectLeaveRequest();

  const [confirming, setConfirming] = React.useState<{
    action: "approve" | "reject";
    request: LeaveRequest;
  } | null>(null);

  const canApprove = user?.role === "admin" || user?.role === "hr" || user?.role === "manager";

  const handleConfirm = async () => {
    if (!confirming) return;
    if (confirming.action === "approve") {
      await approve.mutateAsync(confirming.request.id);
    } else {
      await reject.mutateAsync(confirming.request.id);
    }
  };

  const columns: ColumnDef<LeaveRequest>[] = [
    {
      key: "employee",
      header: "Employee",
      accessor: (row) => row.employee_name ?? row.employee_id,
    },
    {
      key: "leave_type",
      header: "Type",
      accessor: (row) => row.leave_type_name ?? row.leave_type_id,
    },
    {
      key: "start_date",
      header: "Start",
      accessor: (row) => row.start_date,
      sortKey: (row) => row.start_date,
    },
    {
      key: "end_date",
      header: "End",
      accessor: (row) => row.end_date,
    },
    {
      key: "reason",
      header: "Reason",
      accessor: (row) => (
        <span className="line-clamp-1 max-w-48">{row.reason ?? "—"}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      accessor: (row) => <StatusBadge status={row.status} />,
      sortKey: (row) => row.status,
    },
    ...(canApprove
      ? [
          {
            key: "actions",
            header: "",
            accessor: (row: LeaveRequest) =>
              row.status === "pending" ? (
                <div className="flex justify-end gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Approve"
                    onClick={() =>
                      setConfirming({ action: "approve", request: row })
                    }
                  >
                    <Check size={14} className="text-emerald-500" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Reject"
                    onClick={() =>
                      setConfirming({ action: "reject", request: row })
                    }
                  >
                    <X size={14} className="text-red-500" />
                  </Button>
                </div>
              ) : null,
            className: "w-24",
          } satisfies ColumnDef<LeaveRequest>,
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-medium">Leave Requests</h2>
        <Button
          size="sm"
          onClick={() => navigate({ to: "/leave/requests/new" })}
        >
          <Plus size={14} className="mr-1" />
          New Request
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Select value={status} onValueChange={(v) => setStatus(v as string)}>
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
          data={requests ?? []}
          columns={columns}
          searchable
          searchKeys={(row) => [
            row.employee_name ?? "",
            row.leave_type_name ?? "",
            row.reason ?? "",
          ]}
          emptyMessage="No leave requests found."
        />
      )}

      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={
          confirming?.action === "approve"
            ? "Approve Leave Request"
            : "Reject Leave Request"
        }
        description={`Are you sure you want to ${confirming?.action} the leave request from ${confirming?.request.employee_name ?? confirming?.request.employee_id}?`}
        confirmLabel={confirming?.action === "approve" ? "Approve" : "Reject"}
        destructive={confirming?.action === "reject"}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
