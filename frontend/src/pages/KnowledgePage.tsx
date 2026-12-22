import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Boxes,
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  ImageOff,
  Pause,
  Play,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import { categoryBadgeClass } from "@/lib/labels";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";

export function KnowledgePage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [confirmReindex, setConfirmReindex] = useState(false);

  const knowledgeQuery = useQuery({
    queryKey: ["knowledge-stats"],
    queryFn: api.knowledgeStats,
    // Indexing moves while you watch it.
    refetchInterval: 15_000,
  });
  const providersQuery = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const indexingQuery = useQuery({
    queryKey: ["documents", "status-counts", ""],
    queryFn: () => api.documentStatusCounts(),
    refetchInterval: (query) => {
      const data = query.state.data;
      return data && (data.pending + data.processing > 0 || data.paused) ? 3000 : false;
    },
  });
  const indexing = indexingQuery.data;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["knowledge-stats"] });
    queryClient.invalidateQueries({ queryKey: ["documents"] });
    queryClient.invalidateQueries({ queryKey: ["stats"] });
  };

  const reprocess = useMutation({
    mutationFn: (id: string) => api.reprocessDocument(id),
    onSuccess: () => {
      toast.success("Re-indexing queued");
      invalidate();
    },
    onError: (e) => toast.error("Could not queue", asMessage(e)),
  });

  const toggleIndexing = useMutation({
    mutationFn: (paused: boolean) => (paused ? api.pauseIndexing() : api.resumeIndexing()),
    onSuccess: (_state, paused) => {
      toast.success(paused ? "Indexing stopped" : "Indexing resumed");
      invalidate();
    },
    onError: (e) => toast.error("Could not change indexing", asMessage(e)),
  });

  const reindexAll = useMutation({
    mutationFn: () => api.reindexAllDocuments(),
    onSuccess: (response) => {
      toast.success(response.detail, "Progress shows here as the worker gets through them.");
      setConfirmReindex(false);
      invalidate();
    },
    onError: (e) => toast.error("Could not start", asMessage(e)),
  });

  const stats = knowledgeQuery.data;
  const working = (stats?.pending ?? 0) + (stats?.processing ?? 0) > 0;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="AI Knowledge Management"
        description="What the assistant can answer from. Only indexed documents are searched; images and files without a text layer are stored for viewing only."
        actions={
          <>
            {indexing?.paused ? (
              <Button
                variant="outline"
                onClick={() => toggleIndexing.mutate(false)}
                loading={toggleIndexing.isPending}
              >
                <Play />
                Resume indexing
              </Button>
            ) : (
              working && (
                <Button
                  variant="outline"
                  onClick={() => toggleIndexing.mutate(true)}
                  loading={toggleIndexing.isPending}
                >
                  <Pause />
                  Stop indexing
                </Button>
              )
            )}
            <Button
              variant="outline"
              onClick={() => setConfirmReindex(true)}
              disabled={!stats?.documents || indexing?.paused}
            >
              <RefreshCw />
              Re-index everything
            </Button>
          </>
        }
      />

      {knowledgeQuery.isLoading ? (
        <LoadingBlock label="Reading the knowledge base…" />
      ) : knowledgeQuery.isError ? (
        <EmptyState
          icon={<AlertCircle className="size-5" />}
          title="Could not load the knowledge base"
          description={asMessage(knowledgeQuery.error)}
          action={
            <Button variant="outline" onClick={() => knowledgeQuery.refetch()}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <StatCard
              icon={<CheckCircle2 className="size-4" />}
              label="Searchable documents"
              value={formatNumber(stats?.indexed ?? 0)}
              hint={`of ${formatNumber(stats?.documents ?? 0)} stored`}
            />
            <StatCard
              icon={<Boxes className="size-4" />}
              label="Indexed chunks"
              value={formatNumber(stats?.chunks ?? 0)}
              hint="What the AI actually searches"
            />
            <StatCard
              icon={<Clock className="size-4" />}
              label="Waiting"
              value={formatNumber((stats?.pending ?? 0) + (stats?.processing ?? 0))}
              hint={
                working
                  ? `${formatNumber(stats?.processing ?? 0)} in progress`
                  : "Queue is empty"
              }
            />
            <StatCard
              icon={<XCircle className="size-4" />}
              label="Failed"
              value={formatNumber(stats?.failed ?? 0)}
              hint={stats?.failed ? "Listed below" : "None"}
            />
            <StatCard
              icon={<ImageOff className="size-4" />}
              label="Not indexable"
              value={formatNumber(stats?.not_indexable ?? 0)}
              hint="Images and files with no text"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Coverage by category</CardTitle>
                <CardDescription>
                  Searchable documents on each shelf of the library.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {stats?.by_category.length ? (
                  stats.by_category.map((category) => (
                    <div key={category.value} className="flex items-center justify-between gap-3">
                      <Link to={`/documents?category=${category.value}`}>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                            categoryBadgeClass(category.value, category.color),
                          )}
                        >
                          {category.label}
                        </span>
                      </Link>
                      <span
                        className={cn(
                          "text-sm",
                          category.count === 0
                            ? "text-muted-foreground"
                            : "font-medium text-foreground",
                        )}
                      >
                        {formatNumber(category.count)}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">No categories yet.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Brain className="size-4" />
                  Index health
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                <Row label="Last indexed" value={formatDateTime(stats?.last_indexed_at ?? null)} />
                <Row
                  label="Embedding model"
                  value={
                    stats?.embedding_models.length
                      ? stats.embedding_models.join(", ")
                      : "Nothing indexed yet"
                  }
                />
                {providersQuery.data && (
                  <Row
                    label="Active profile"
                    value={`${providersQuery.data.profile} · ${providersQuery.data.chat_model}`}
                  />
                )}
                <Row
                  label="Models without documents"
                  value={
                    <Link
                      to="/boiler-models"
                      className={cn(
                        "hover:underline",
                        (stats?.boiler_models_without_documents ?? 0) > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : undefined,
                      )}
                    >
                      {formatNumber(stats?.boiler_models_without_documents ?? 0)}
                    </Link>
                  }
                />
                {stats && stats.embedding_models.length > 1 && (
                  <p className="rounded-md bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
                    More than one embedding model is in use. Vectors from different models are not
                    comparable — re-index everything so search stays accurate.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="size-4" />
                Documents the AI cannot read
              </CardTitle>
              <CardDescription>
                These failed to index, so the assistant will never quote them. Fix the cause, then
                re-index.
              </CardDescription>
            </CardHeader>
            {!stats?.failures.length ? (
              <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-emerald-600" />
                Everything indexed cleanly.
              </CardContent>
            ) : (
              <div className="divide-y divide-border border-t border-border">
                {stats.failures.map((failure) => (
                  <div key={failure.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/documents/${failure.id}`}
                        className="truncate text-sm font-medium hover:text-primary hover:underline"
                      >
                        {failure.title}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {failure.original_filename}
                      </p>
                      {failure.error_message && (
                        <p className="mt-0.5 break-words text-xs text-destructive">
                          {failure.error_message}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => reprocess.mutate(failure.id)}
                      loading={reprocess.isPending && reprocess.variables === failure.id}
                    >
                      <RefreshCw />
                      Re-index
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {(stats?.boiler_models_without_documents ?? 0) > 0 && (
            <Card>
              <CardContent className="flex items-center gap-3 pt-5 text-sm">
                <Flame className="size-4 shrink-0 text-amber-600" />
                <p className="text-muted-foreground">
                  {formatNumber(stats!.boiler_models_without_documents)} active boiler model(s)
                  have no documents linked, so the assistant has nothing model-specific to answer
                  from. <Badge variant="outline">Link documents in the Document Centre</Badge>
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmReindex}
        onClose={() => setConfirmReindex(false)}
        onConfirm={() => reindexAll.mutate()}
        loading={reindexAll.isPending}
        destructive={false}
        confirmLabel="Re-index everything"
        title="Re-index the whole knowledge base?"
        message={
          <>
            Every document is extracted and embedded again, which calls the embedding provider for
            all {formatNumber(stats?.documents ?? 0)} of them and costs AI credits. Search keeps
            working on the old vectors while it runs. Do this after switching embedding provider or
            model.
          </>
        }
      />
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary/12 text-primary">
          {icon}
        </span>
        {label}
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right font-medium">{value}</span>
    </div>
  );
}

function asMessage(error: unknown): string | undefined {
  return error instanceof ApiError ? error.message : undefined;
}
