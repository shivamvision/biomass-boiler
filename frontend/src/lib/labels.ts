import type {
  AssistanceMethod,
  BoilerFeature,
  DocumentCategory,
  DocumentRecord,
  IssuePriority,
  IssueStatus,
} from "@/types";

/**
 * Categories are admin-managed, so labels come from the API. Their colour is
 * stored as a token (the same names the mobile app uses); these are the classes
 * for each one. An unknown token, or none at all, gets the neutral badge.
 */
const COLOR_TOKEN_CLASSES: Record<string, string> = {
  primary: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  teal: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  danger: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  purple: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  info: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  slate: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  neutral: "bg-muted text-muted-foreground",
};

/** Colour tokens an admin can pick from, in the order shown in the picker. */
export const CATEGORY_COLOR_OPTIONS = Object.keys(COLOR_TOKEN_CLASSES);

/** Fallback for the categories that shipped with the product, so the look survives. */
const DEFAULT_CATEGORY_COLORS: Record<string, string> = {
  installation: "primary",
  operation: "teal",
  troubleshooting: "danger",
  maintenance: "purple",
  user_manual: "info",
  service_manual: "danger",
  technical_manual: "info",
  service_bulletin: "warning",
  wiring_diagram: "warning",
  parts_image: "slate",
  image: "slate",
  other: "neutral",
};

export function categoryBadgeClass(category: DocumentCategory, color?: string | null): string {
  const token = color ?? DEFAULT_CATEGORY_COLORS[category] ?? "neutral";
  return COLOR_TOKEN_CLASSES[token] ?? COLOR_TOKEN_CLASSES.neutral!;
}

/** "service_bulletin" → "Service Bulletin", for a category the API hasn't loaded yet. */
export function humanizeSlug(slug: string): string {
  return slug
    .split("_")
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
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
