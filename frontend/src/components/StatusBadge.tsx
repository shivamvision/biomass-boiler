import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/primitives";
import type { DocumentStatus } from "@/types";

const CONFIG: Record<
  DocumentStatus,
  { label: string; variant: "default" | "primary" | "success" | "warning" | "destructive" }
> = {
  pending: { label: "Queued", variant: "default" },
  processing: { label: "Indexing", variant: "primary" },
  ready: { label: "Ready", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const { label, variant } = CONFIG[status];
  return (
    <Badge variant={variant}>
      {status === "pending" && <Clock className="size-3" />}
      {status === "processing" && <Loader2 className="size-3 animate-spin" />}
      {status === "ready" && <CheckCircle2 className="size-3" />}
      {status === "failed" && <AlertCircle className="size-3" />}
      {label}
    </Badge>
  );
}

/** True while a document is still moving through the ingestion pipeline. */
export function isInFlight(status: DocumentStatus): boolean {
  return status === "pending" || status === "processing";
}
