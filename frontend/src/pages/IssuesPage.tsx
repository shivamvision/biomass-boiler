import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Search as SearchIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { IssueStatusBadge, PriorityBadge } from "@/components/IssueBadges";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, Card, EmptyState, LoadingBlock, Pagination } from "@/components/ui/primitives";
import { useAuth } from "@/context/AuthContext";
import { useDebounced } from "@/hooks/useDebounced";
import { ApiError, api } from "@/lib/api";
import {
  ISSUE_PRIORITY_LABELS,
  ISSUE_STATUS_LABELS,
  boilerModelLabel,
} from "@/lib/labels";
import { cn, formatRelative } from "@/lib/utils";
import type { IssuePriority, IssueStatus } from "@/types";

const PAGE_SIZE = 20;

const STATUSES = Object.entries(ISSUE_STATUS_LABELS) as [IssueStatus, string][];
const PRIORITIES = Object.entries(ISSUE_PRIORITY_LABELS) as [IssuePriority, string][];

export function IssuesPage() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();

  const page = Number(params.get("page") ?? 1);
  const statuses = params.getAll("status");
  const priority = params.get("priority") ?? "";
  const boilerModelId = params.get("boiler_model") ?? "";
  const faultTypeId = params.get("fault_type") ?? "";
  const [searchInput, setSearchInput] = useState(params.get("q") ?? "");
  const search = useDebounced(searchInput, 300);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  const toggleStatus = (status: IssueStatus) => {
    const next = new URLSearchParams(params);
    const current = new Set(statuses);
    current.has(status) ? current.delete(status) : current.add(status);
    next.delete("status");
    STATUSES.forEach(([value]) => current.has(value) && next.append("status", value));
    next.delete("page");
    setParams(next, { replace: true });
  };

  useEffect(() => {
    const current = params.get("q") ?? "";
    if (current !== search) setParam("q", search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data: boilerModels } = useQuery({
    queryKey: ["boiler-models", "filter-options"],
    queryFn: () => api.listBoilerModels({ page_size: 200, sort: "name" }),
  });

  const { data: faultTypes = [] } = useQuery({
    queryKey: ["fault-types", "all"],
    queryFn: () => api.listFaultTypes({ include_inactive: true }),
  });

  const issuesQuery = useQuery({
    queryKey: ["issues", { page, search, statuses, priority, boilerModelId, faultTypeId }],
    queryFn: () =>
      api.listIssues({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        status: statuses.length ? statuses : undefined,
        priority: priority || undefined,
        boiler_model_id: boilerModelId || undefined,
        fault_type_id: faultTypeId || undefined,
      }),
    refetchInterval: 30_000,
  });

  const issues = issuesQuery.data?.items ?? [];
  const total = issuesQuery.data?.total ?? 0;
  const activeFilters =
    [search, priority, boilerModelId, faultTypeId].filter(Boolean).length + statuses.length;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Issues"
        description={
          isAdmin
            ? "Faults raised by engineers from the mobile app's diagnose flow."
            : "Faults you have raised from the mobile app."
        }
      />

      <div className="flex flex-wrap gap-2">
        {STATUSES.map(([value, label]) => {
          const active = statuses.includes(value);
          return (
            <button
              key={value}
              onClick={() => toggleStatus(value)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition-colors",
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card hover:bg-accent",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
          <div className="relative min-w-56 flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search HS-2026-00042, title, description, serial or site…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <Select
            className="w-40"
            value={priority}
            onChange={(e) => setParam("priority", e.target.value)}
          >
            <option value="">Any priority</option>
            {PRIORITIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            className="w-48"
            value={boilerModelId}
            onChange={(e) => setParam("boiler_model", e.target.value)}
          >
            <option value="">Any boiler model</option>
            {boilerModels?.items.map((model) => (
              <option key={model.id} value={model.id}>
                {boilerModelLabel(model)}
              </option>
            ))}
          </Select>
          <Select
            className="w-48"
            value={faultTypeId}
            onChange={(e) => setParam("fault_type", e.target.value)}
          >
            <option value="">Any fault type</option>
            {faultTypes.map((fault) => (
              <option key={fault.id} value={fault.id}>
                {fault.name}
              </option>
            ))}
          </Select>
          {activeFilters > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchInput("");
                setParams(new URLSearchParams(), { replace: true });
              }}
            >
              <X />
              Clear
            </Button>
          )}
        </div>

        {issuesQuery.isLoading ? (
          <LoadingBlock label="Loading issues…" />
        ) : issuesQuery.isError ? (
          <EmptyState
            icon={<X className="size-5" />}
            title="Could not load issues"
            description={
              issuesQuery.error instanceof ApiError ? issuesQuery.error.message : undefined
            }
            action={
              <Button variant="outline" onClick={() => issuesQuery.refetch()}>
                Try again
              </Button>
            }
          />
        ) : issues.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="size-5" />}
            title={activeFilters ? "No issues match those filters" : "No issues yet"}
            description={
              activeFilters
                ? "Try clearing a filter or widening your search."
                : "Issues appear here when engineers start a diagnosis in the mobile app."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Issue</th>
                  <th className="hidden px-2 py-2.5 font-medium xl:table-cell">Fault</th>
                  <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Boiler model</th>
                  <th className="px-2 py-2.5 font-medium">Priority</th>
                  <th className="px-2 py-2.5 font-medium">Status</th>
                  <th className="hidden px-2 py-2.5 font-medium md:table-cell">Reported</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) => (
                  <tr
                    key={issue.id}
                    className="border-b border-border last:border-0 hover:bg-accent/40"
                  >
                    <td className="px-4 py-3">
                      <Link to={`/issues/${issue.id}`} className="group block min-w-0">
                        <span className="font-mono text-xs text-muted-foreground">
                          {issue.reference}
                        </span>
                        <p className="truncate font-medium group-hover:text-primary group-hover:underline">
                          {issue.title}
                        </p>
                        {issue.site_name && (
                          <p className="truncate text-xs text-muted-foreground">
                            {issue.site_name}
                          </p>
                        )}
                      </Link>
                    </td>
                    <td className="hidden px-2 py-3 xl:table-cell">
                      {issue.fault_type ? (
                        <button
                          onClick={() =>
                            setParam(
                              "fault_type",
                              faultTypeId === issue.fault_type!.id ? "" : issue.fault_type!.id,
                            )
                          }
                          title={`Filter by ${issue.fault_type.name}`}
                        >
                          <Badge variant="outline">{issue.fault_type.name}</Badge>
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Not categorised</span>
                      )}
                    </td>
                    <td className="hidden px-2 py-3 text-muted-foreground lg:table-cell">
                      {issue.boiler_model ? boilerModelLabel(issue.boiler_model) : "—"}
                    </td>
                    <td className="px-2 py-3">
                      <PriorityBadge priority={issue.priority} />
                    </td>
                    <td className="px-2 py-3">
                      <IssueStatusBadge status={issue.status} />
                    </td>
                    <td className="hidden px-2 py-3 md:table-cell">
                      <p className="text-xs">{formatRelative(issue.created_at)}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {issue.reporter?.full_name ?? "Unknown"}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPageChange={(next) => setParam("page", String(next))}
        />
      </Card>
    </div>
  );
}
