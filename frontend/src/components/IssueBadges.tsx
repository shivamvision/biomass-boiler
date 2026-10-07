import { AlertTriangle, CheckCircle2, CircleDot, Loader2, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/primitives";
import { ISSUE_PRIORITY_LABELS, ISSUE_STATUS_LABELS } from "@/lib/labels";
import type { IssuePriority, IssueStatus } from "@/types";

type Variant = "default" | "primary" | "success" | "warning" | "destructive" | "outline";

const STATUS_VARIANTS: Record<IssueStatus, Variant> = {
  open: "warning",
  in_progress: "primary",
  resolved: "success",
  closed: "default",
};

const PRIORITY_VARIANTS: Record<IssuePriority, Variant> = {
  low: "outline",
  medium: "default",
  high: "warning",
  critical: "destructive",
};

export function IssueStatusBadge({ status }: { status: IssueStatus }) {
  return (
    <Badge variant={STATUS_VARIANTS[status]}>
      {status === "open" && <CircleDot className="size-3" />}
      {status === "in_progress" && <Loader2 className="size-3" />}
      {status === "resolved" && <CheckCircle2 className="size-3" />}
      {status === "closed" && <XCircle className="size-3" />}
      {ISSUE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: IssuePriority }) {
  return (
    <Badge variant={PRIORITY_VARIANTS[priority]}>
      {priority === "critical" && <AlertTriangle className="size-3" />}
      {ISSUE_PRIORITY_LABELS[priority]}
    </Badge>
  );
}
