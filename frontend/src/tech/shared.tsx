/**
 * Building blocks of the technician panel, the web twin of the mobile app's
 * components/domain.tsx: cards, rows, pickers and the favourites / unread hooks.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Flame, Search, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { BoilerModelPhoto, CategoryBadge, DocumentThumb } from "@/components/ApiImage";
import { IssueStatusBadge, PriorityBadge } from "@/components/IssueBadges";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/form";
import { Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useDebounced } from "@/hooks/useDebounced";
import { ApiError, api } from "@/lib/api";
import { boilerModelLabel } from "@/lib/labels";
import { cn, formatBytes, formatDate, formatRelative } from "@/lib/utils";
import type { BoilerModelBrief, DocumentRecord, FavoriteIds, Issue, UserBoiler } from "@/types";

export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e);

// ---------------------------------------------------------------------------
// Page furniture
// ---------------------------------------------------------------------------

/** Centred page column with the green-accent hero heading the mobile app uses. */
export function TechPage({
  title,
  accent,
  description,
  actions,
  children,
  wide,
}: {
  title: string;
  accent?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={cn("mx-auto space-y-6 px-6 py-8", wide ? "max-w-6xl" : "max-w-4xl")}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {title} {accent && <span className="text-primary">{accent}</span>}
          </h1>
          {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function SectionTitle({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {action}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card hover:border-primary/50 hover:bg-primary/5",
      )}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

export function modelsLine(doc: Pick<DocumentRecord, "boiler_models">): string {
  const names = doc.boiler_models.map((m) => m.name).join(", ");
  if (doc.boiler_models.length === 0) return "For all HERZ boiler models";
  return doc.boiler_models.length === 1 ? `For model: ${names}` : `For models: ${names}`;
}

export function DocumentCard({
  document,
  issueId,
  subtitle,
  showUpdated,
  right,
}: {
  document: DocumentRecord;
  issueId?: string;
  subtitle?: string;
  showUpdated?: boolean;
  right?: ReactNode;
}) {
  const to = `/documents/${document.id}${issueId ? `?issueId=${issueId}` : ""}`;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/50">
      <Link to={to} className="flex min-w-0 flex-1 items-center gap-3">
        <DocumentThumb doc={document} className="h-[60px] w-[46px]" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="line-clamp-2 text-sm font-medium">{document.title}</p>
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge category={document.category} />
          </div>
          <p className="truncate text-xs text-muted-foreground">{subtitle ?? modelsLine(document)}</p>
          <p className="text-xs text-muted-foreground">
            {document.extension.toUpperCase()} • {formatBytes(document.size_bytes)}
            {showUpdated && ` • Updated ${formatDate(document.updated_at)}`}
          </p>
        </div>
      </Link>
      {right}
    </div>
  );
}

/** Opens a document's file in a new tab (fetched with the auth header). */
export async function openDocumentFile(id: string) {
  // Open the tab synchronously so popup blockers allow it, then point it at the file.
  const tab = window.open("", "_blank");
  try {
    const blob = await api.fetchDocumentBlob(id);
    const url = URL.createObjectURL(blob);
    if (tab) tab.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

export function IssueRow({ issue, badges }: { issue: Issue; badges?: boolean }) {
  return (
    <Link
      to={`/issues/${issue.id}`}
      className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-accent"
    >
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
        <AlertTriangle className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{issue.title}</p>
        <p className="text-xs text-muted-foreground">
          #{issue.reference} • {formatRelative(issue.created_at)}
        </p>
        {badges && (
          <div className="mt-1 flex gap-1.5">
            <PriorityBadge priority={issue.priority} />
          </div>
        )}
      </div>
      <IssueStatusBadge status={issue.status} />
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Pickers
// ---------------------------------------------------------------------------

export type PickedModel = { model: BoilerModelBrief | null; boiler?: UserBoiler };

/** "Boiler model" field: a dialog with the technician's own boilers and the catalogue. */
export function BoilerModelField({
  value,
  onChange,
  label = "Boiler model",
  showMyBoilers = true,
}: {
  value: BoilerModelBrief | null;
  onChange: (picked: PickedModel) => void;
  label?: string;
  showMyBoilers?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput, 250);

  const models = useQuery({
    queryKey: ["boiler-models", "tech-picker", search],
    queryFn: () => api.listBoilerModels({ search: search || undefined, page_size: 50, sort: "name" }),
    enabled: open,
  });
  const boilers = useQuery({
    queryKey: ["my-boilers"],
    queryFn: () => api.myBoilers(),
    enabled: open && showMyBoilers,
  });

  const pick = (picked: PickedModel) => {
    onChange(picked);
    setOpen(false);
    setSearchInput("");
  };

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-full items-center gap-2 rounded-md border border-border bg-background px-3 text-left text-sm hover:border-primary/50"
      >
        <Flame className="size-4 text-primary" />
        <span className={cn("flex-1 truncate", !value && "text-muted-foreground")}>
          {value ? boilerModelLabel(value) : "Select the boiler model"}
        </span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} title="Choose boiler model">
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by model name, code or keyword..."
              className="pl-8"
            />
          </div>
          {value && (
            <button
              type="button"
              onClick={() => pick({ model: null })}
              className="text-sm font-medium text-destructive hover:underline"
            >
              Clear selection
            </button>
          )}
          <div className="scrollbar-thin max-h-[55vh] space-y-4 overflow-y-auto pr-1">
            {showMyBoilers && !search && (boilers.data?.length ?? 0) > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  My boilers
                </p>
                {boilers.data!.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() =>
                      pick({
                        model: b.boiler_model
                          ? {
                              id: b.boiler_model.id,
                              name: b.boiler_model.name,
                              model_number: b.boiler_model.model_number,
                            }
                          : null,
                        boiler: b,
                      })
                    }
                    className="flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-accent"
                  >
                    <BoilerModelPhoto imageUrl={b.boiler_model?.image_url ?? null} className="h-12 w-10" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {b.nickname || b.boiler_model?.name || b.serial_number || "—"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[b.boiler_model?.name, b.serial_number && `S/N ${b.serial_number}`, b.site_name]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="space-y-1">
              {showMyBoilers && !search && (boilers.data?.length ?? 0) > 0 && (
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  All models
                </p>
              )}
              {models.isLoading ? (
                <div className="flex justify-center py-6">
                  <Spinner />
                </div>
              ) : (models.data?.items.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-sm">
                  <p className="font-medium">No boiler models found</p>
                  <p className="text-muted-foreground">
                    Try another search, or ask an administrator to add the model.
                  </p>
                </div>
              ) : (
                models.data!.items.map((m) => {
                  const selected = value?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        pick({ model: { id: m.id, name: m.name, model_number: m.model_number } })
                      }
                      className={cn(
                        "flex w-full items-center gap-3 rounded-md border p-2 text-left hover:bg-accent",
                        selected ? "border-primary" : "border-transparent",
                      )}
                    >
                      <BoilerModelPhoto imageUrl={m.image_url} className="h-12 w-10" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{m.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[m.model_number, m.fuel_type].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      {selected && <Check className="size-4 text-primary" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

/** "What kind of fault?" chips. Renders nothing when no fault types exist. */
export function FaultTypeChips({
  value,
  onChange,
  disabled,
  hint = true,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
  hint?: boolean;
}) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["fault-types", "active"],
    queryFn: () => api.listFaultTypes(),
    staleTime: 24 * 3600_000,
  });
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading fault types…</p>;
  if (data.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">What kind of fault?</p>
      <div className={cn("flex flex-wrap gap-2", disabled && "pointer-events-none opacity-60")}>
        <Chip active={value === null} onClick={() => onChange(null)}>
          Not sure
        </Chip>
        {data.map((f) => (
          <Chip key={f.id} active={value === f.id} onClick={() => onChange(value === f.id ? null : f.id)}>
            {f.name}
          </Chip>
        ))}
      </div>
      {hint && (
        <p className="text-xs text-muted-foreground">
          Optional — it helps HERZ spot the faults that come up most often.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Favourites and notifications
// ---------------------------------------------------------------------------

export function useFavorites() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ["favorite-ids"], queryFn: () => api.favoriteIds() });

  const toggle = useMutation({
    mutationFn: ({ kind, id, on }: { kind: "document" | "model"; id: string; on: boolean }) =>
      kind === "document" ? api.setDocumentFavorite(id, on) : api.setModelFavorite(id, on),
    onMutate: async ({ kind, id, on }) => {
      await queryClient.cancelQueries({ queryKey: ["favorite-ids"] });
      const previous = queryClient.getQueryData<FavoriteIds>(["favorite-ids"]);
      const key = kind === "document" ? "document_ids" : "boiler_model_ids";
      queryClient.setQueryData<FavoriteIds>(["favorite-ids"], (old) => {
        const base = old ?? { document_ids: [], boiler_model_ids: [] };
        const ids = base[key].filter((x) => x !== id);
        return { ...base, [key]: on ? [...ids, id] : ids };
      });
      return { previous };
    },
    onError: (e, _v, context) => {
      queryClient.setQueryData(["favorite-ids"], context?.previous);
      toast.error("Could not update favorites", errorText(e));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["favorite-ids"] });
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
  });

  return {
    isDocument: (id: string) => data?.document_ids.includes(id) ?? false,
    isModel: (id: string) => data?.boiler_model_ids.includes(id) ?? false,
    setDocument: (id: string, on: boolean) => toggle.mutate({ kind: "document", id, on }),
    setModel: (id: string, on: boolean) => toggle.mutate({ kind: "model", id, on }),
  };
}

export function useUnreadCount(): number {
  const { data } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () => api.unreadCount(),
    refetchInterval: 60_000,
  });
  return data?.unread ?? 0;
}

// ---------------------------------------------------------------------------
// Small things
// ---------------------------------------------------------------------------

export function MenuRow({
  icon,
  title,
  subtitle,
  to,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  to?: string;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {subtitle && <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>}
      </span>
      <ChevronRight className="size-4 text-muted-foreground" />
    </>
  );
  const className =
    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent";
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {body}
    </button>
  );
}

export function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex items-start justify-between gap-6 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

export function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
      aria-label={label}
      title={label}
    >
      <X className="size-4" />
    </button>
  );
}
