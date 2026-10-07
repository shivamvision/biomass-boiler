import type {
  AssistanceMethod,
  BoilerFeature,
  DocumentCategory,
  DocumentRecord,
  IssuePriority,
  IssueStatus,
} from "@/types";

/** Mirrors the API's CATEGORY_LABELS (backend/app/schemas/document.py). */
export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  installation: "Installation",
  operation: "Operation",
  troubleshooting: "Troubleshooting",
  maintenance: "Maintenance",
  user_manual: "User Manual",
  service_manual: "Service Manual",
  wiring_diagram: "Wiring Diagram",
  image: "Image",
  other: "Other",
};

export const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS) as [DocumentCategory, string][];

/** Badge colours per category, matching the mobile app's document badges. */
const CATEGORY_BADGE_CLASSES: Record<DocumentCategory, string> = {
  installation: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  operation: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  troubleshooting: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  maintenance: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  user_manual: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  service_manual: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  wiring_diagram: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  image: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  other: "bg-muted text-muted-foreground",
};

export function categoryBadgeClass(category: DocumentCategory): string {
  return CATEGORY_BADGE_CLASSES[category] ?? CATEGORY_BADGE_CLASSES.other;
}

/** Mirrors app.models.boiler.BOILER_FEATURES. */
export const BOILER_FEATURE_LABELS: Record<BoilerFeature, string> = {
  high_efficiency: "High Efficiency",
  automatic_operation: "Automatic Operation",
  low_emissions: "Low Emissions",
  condensing_technology: "Condensing Technology",
  compact_design: "Compact Design",
  remote_monitoring: "Remote Monitoring",
  multi_fuel: "Multi-Fuel",
  quiet_operation: "Quiet Operation",
};

export const BOILER_FEATURE_OPTIONS = Object.entries(BOILER_FEATURE_LABELS) as [
  BoilerFeature,
  string,
][];

/** "351–501 kW", "up to 501 kW", "from 351 kW", or null when neither is set. */
export function outputRangeLabel(model: {
  output_min_kw: number | null;
  output_max_kw: number | null;
}): string | null {
  const fmt = (n: number) => new Intl.NumberFormat().format(n);
  const { output_min_kw: low, output_max_kw: high } = model;
  if (low != null && high != null) {
    return low === high ? `${fmt(high)} kW` : `${fmt(low)}–${fmt(high)} kW`;
  }
  if (high != null) return `up to ${fmt(high)} kW`;
  if (low != null) return `from ${fmt(low)} kW`;
  return null;
}

export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

export const ISSUE_PRIORITY_LABELS: Record<IssuePriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

export const ASSISTANCE_METHOD_LABELS: Record<AssistanceMethod, string> = {
  ai_assistant: "AI Assistant",
  documentation: "Documentation",
};

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp"]);

/** Images are stored for viewing only — they are never text-extracted or embedded. */
export function isImageDocument(doc: Pick<DocumentRecord, "extension">): boolean {
  return IMAGE_EXTENSIONS.has(doc.extension.toLowerCase());
}

export function boilerModelLabel(model: { name: string; model_number: string | null }): string {
  return model.model_number ? `${model.name} (${model.model_number})` : model.name;
}
