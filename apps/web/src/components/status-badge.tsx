import { Badge } from "@hris-app/ui/components/badge";
import { cn } from "@hris-app/ui/lib/utils";

export type Status =
  | "present"
  | "absent"
  | "late"
  | "early_departure"
  | "leave"
  | "holiday"
  | "weekend"
  | "pending"
  | "approved"
  | "rejected"
  | "active"
  | "inactive"
  | "draft"
  | "processing"
  | "pending_approval"
  | "locked"
  | "cancelled"
  | "processed"
  | "paid";

const STATUS_STYLES: Record<Status, string> = {
  present:
    "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  absent: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
  late: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  early_departure:
    "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20",
  leave: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  holiday:
    "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20",
  weekend:
    "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
  pending:
    "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  approved:
    "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  rejected: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
  active:
    "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  inactive: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
  draft: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
  processing:
    "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  pending_approval:
    "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  locked:
    "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
  cancelled: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
  processed: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  paid: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
};

interface StatusBadgeProps {
  status: Status | string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const style =
    STATUS_STYLES[status as Status] ??
    "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20";

  return (
    <Badge
      variant="outline"
      className={cn("border text-[0.625rem] font-medium capitalize", style, className)}
    >
      {status.replace(/_/g, " ")}
    </Badge>
  );
}
