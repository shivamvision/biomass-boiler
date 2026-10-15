import { useQuery } from "@tanstack/react-query";
import {
  Boxes,
  ClipboardList,
  Cpu,
  Database,
  FileText,
  HardDrive,
  HardHat,
  Wrench,
} from "lucide-react";
import { useState } from "react";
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
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { cn, formatBytes, formatNumber, formatRelative } from "@/lib/utils";

export function DashboardPage() {
  const { isAdmin } = useAuth();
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
            icon={<HardHat className="size-4" />}
            label="Total technicians"
            value={formatNumber(stats?.technicians ?? 0)}
            hint={`${formatNumber(stats?.active_technicians ?? 0)} active · ${formatNumber(
              stats?.administrators ?? 0,
            )} admins`}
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

      {/* The faults endpoint is admin-only, so engineers do not see an empty card. */}
      {isAdmin && <MostCommonFaultsCard />}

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

const FAULT_PERIODS: { label: string; days?: number }[] = [
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
  { label: "12 months", days: 365 },
  { label: "All time" },
];

/**
 * Which faults engineers hit most, from the fault type chosen when a case is
 * logged. Cases with no fault type are counted separately rather than hidden,
 * so the ranking is never quietly based on a fraction of the data.
 */
function MostCommonFaultsCard() {
  const [periodIndex, setPeriodIndex] = useState(1);
  const period = FAULT_PERIODS[periodIndex]!;

  const faultsQuery = useQuery({
    queryKey: ["fault-stats", period.days ?? "all"],
    queryFn: () => api.faultStats({ days: period.days, limit: 8 }),
  });

  const stats = faultsQuery.data;
  const busiest = stats?.items[0]?.count ?? 0;

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <Wrench className="size-4" />
            Most common faults
          </CardTitle>
          <CardDescription>
            Ranked by the fault type chosen when the case was logged.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-1">
          {FAULT_PERIODS.map((item, index) => (
            <button
              key={item.label}
              onClick={() => setPeriodIndex(index)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                index === periodIndex
                  ? "bg-primary/12 text-primary"
                  : "text-muted-foreground hover:bg-accent",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </CardHeader>

      {faultsQuery.isLoading ? (
        <LoadingBlock />
      ) : !stats?.items.length ? (
        <EmptyState
          icon={<Wrench className="size-5" />}
          title="No cases in this period"
          description="Faults appear here once engineers log cases from the mobile app."
        />
      ) : (
        <CardContent className="space-y-3">
          {stats.items.map((fault) => (
            <div key={fault.fault_type_id ?? "uncategorised"} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                {fault.fault_type_id ? (
                  <Link
                    to={`/issues?fault_type=${fault.fault_type_id}`}
                    className="truncate font-medium hover:text-primary hover:underline"
                  >
                    {fault.name}
                  </Link>
                ) : (
                  <span className="truncate text-muted-foreground">{fault.name}</span>
                )}
                <span className="shrink-0 text-muted-foreground">
                  {formatNumber(fault.count)}
                  {fault.open_count > 0 && ` · ${formatNumber(fault.open_count)} open`}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full",
                    fault.fault_type_id ? "bg-primary" : "bg-muted-foreground/40",
                  )}
                  style={{ width: `${busiest ? (fault.count / busiest) * 100 : 0}%` }}
                />
              </div>
            </div>
          ))}

          <p className="pt-1 text-xs text-muted-foreground">
            {formatNumber(stats.total_cases)} case(s) in this period
            {stats.uncategorised > 0 &&
              ` · ${formatNumber(stats.uncategorised)} without a fault type, so the ranking covers ${formatNumber(stats.categorised)}`}
            .
          </p>
        </CardContent>
      )}
    </Card>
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
