import { useQuery } from "@tanstack/react-query";
import {
  Boxes,
  ClipboardList,
  Cpu,
  Database,
  FileText,
  HardDrive,
  Users as UsersIcon,
} from "lucide-react";
import { Link } from "react-router-dom";

import { PriorityBadge } from "@/components/IssueBadges";
import { PageHeader } from "@/components/layout/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { formatBytes, formatNumber, formatRelative } from "@/lib/utils";

export function DashboardPage() {
  const statsQuery = useQuery({ queryKey: ["stats"], queryFn: api.stats, refetchInterval: 15000 });
  const recentQuery = useQuery({
    queryKey: ["recent-documents"],
    queryFn: () => api.recentDocuments(8),
    refetchInterval: 15000,
  });
  const storageQuery = useQuery({ queryKey: ["storage"], queryFn: api.storageStats });
  const providersQuery = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const issueStatsQuery = useQuery({
    queryKey: ["issue-stats"],
    queryFn: api.issueStats,
    refetchInterval: 30000,
  });
  const openIssuesQuery = useQuery({
    queryKey: ["issues", "dashboard-open"],
    queryFn: () =>
      api.listIssues({ status: ["open", "in_progress"], page_size: 5, sort: "created_at" }),
    refetchInterval: 30000,
  });

  const stats = statsQuery.data;
  const issueStats = issueStatsQuery.data;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Dashboard"
        description="Corpus health, indexing state and the active AI configuration."
      />

      {statsQuery.isLoading ? (
        <LoadingBlock label="Loading statistics…" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard
            icon={<FileText className="size-4" />}
            label="Documents"
            value={formatNumber(stats?.total_documents ?? 0)}
            hint={`${formatNumber(stats?.by_status?.ready ?? 0)} ready to search`}
          />
          <StatCard
            icon={<Boxes className="size-4" />}
            label="Indexed chunks"
            value={formatNumber(stats?.total_chunks ?? 0)}
            hint="Vector search units"
          />
          <StatCard
            icon={<HardDrive className="size-4" />}
            label="Stored files"
            value={formatBytes(stats?.total_size_bytes ?? 0)}
            hint={
              storageQuery.data
                ? `${formatBytes(storageQuery.data.free_bytes)} free on disk`
                : undefined
            }
          />
          <StatCard
            icon={<UsersIcon className="size-4" />}
            label="Users"
            value={formatNumber(stats?.total_users ?? 0)}
            hint={`${formatNumber(stats?.active_users ?? 0)} active`}
          />
          <StatCard
            icon={<ClipboardList className="size-4" />}
            label="Open issues"
            value={formatNumber(issueStats?.open_total ?? 0)}
            hint={
              issueStats
                ? `${formatNumber(issueStats.by_priority.critical ?? 0)} critical · ${formatNumber(issueStats.total)} total`
                : undefined
            }
          />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recently uploaded</CardTitle>
            <CardDescription>The newest additions to the knowledge base.</CardDescription>
          </CardHeader>
          {recentQuery.isLoading ? (
            <LoadingBlock />
          ) : !recentQuery.data?.length ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title="Nothing uploaded yet"
              description="Head to the Document Centre to add your first manual or log."
            />
          ) : (
            <div className="divide-y divide-border">
              {recentQuery.data.map((doc) => (
                <Link
                  key={doc.id}
                  to={`/documents/${doc.id}`}
                  className="flex items-center gap-3 px-5 py-3 hover:bg-accent/40"
                >
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{doc.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {doc.uploader?.full_name ?? "Unknown"} · {formatRelative(doc.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={doc.status} />
                </Link>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="size-4" />
                Open issues
              </CardTitle>
              <CardDescription>The latest faults raised from the field.</CardDescription>
            </CardHeader>
            {openIssuesQuery.isLoading ? (
              <LoadingBlock />
            ) : !openIssuesQuery.data?.items.length ? (
              <CardContent className="text-sm text-muted-foreground">
                No open issues.
              </CardContent>
            ) : (
              <div className="divide-y divide-border border-t border-border">
                {openIssuesQuery.data.items.map((issue) => (
                  <Link
                    key={issue.id}
                    to={`/issues/${issue.id}`}
                    className="flex items-center gap-3 px-5 py-2.5 hover:bg-accent/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{issue.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {issue.reference} · {formatRelative(issue.created_at)}
                      </p>
                    </div>
                    <PriorityBadge priority={issue.priority} />
                  </Link>
                ))}
                <Link
                  to="/issues?status=open&status=in_progress"
                  className="block px-5 py-2.5 text-xs font-medium text-primary hover:underline"
                >
                  View all issues
                </Link>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Cpu className="size-4" />
                AI configuration
              </CardTitle>
              <CardDescription>Switch profiles with AI_PROFILE in the backend .env.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {providersQuery.data ? (
                <>
                  <Row label="Profile" value={providersQuery.data.profile} />
                  <Row
                    label="Embeddings"
                    value={`${providersQuery.data.embedding_provider} · ${providersQuery.data.embedding_model}`}
                  />
                  <Row label="Dimensions" value={providersQuery.data.embedding_dim} />
                  <Row
                    label="Chat"
                    value={`${providersQuery.data.chat_provider} · ${providersQuery.data.chat_model}`}
                  />
                </>
              ) : (
                <p className="text-muted-foreground">Loading…</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="size-4" />
                By status
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {Object.keys(stats?.by_status ?? {}).length === 0 ? (
                <p className="text-muted-foreground">No documents yet.</p>
              ) : (
                Object.entries(stats!.by_status).map(([key, count]) => (
                  <Row key={key} label={key} value={formatNumber(count)} />
                ))
              )}
              {Object.keys(stats?.by_extension ?? {}).length > 0 && (
                <>
                  <div className="!mt-4 border-t border-border pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    By file type
                  </div>
                  {Object.entries(stats!.by_extension).map(([ext, count]) => (
                    <Row key={ext} label={`.${ext}`} value={formatNumber(count)} />
                  ))}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="capitalize text-muted-foreground">{label}</span>
      <span className="truncate font-medium">{value}</span>
    </div>
  );
}
