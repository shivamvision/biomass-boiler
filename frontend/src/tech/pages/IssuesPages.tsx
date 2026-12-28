import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Bot,
  CheckCheck,
  ClipboardList,
  MessagesSquare,
  PlusCircle,
  RotateCcw,
  Search as SearchIcon,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { IssueStatusBadge, PriorityBadge } from "@/components/IssueBadges";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form";
import { Card, EmptyState, LoadingBlock } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useDebounced } from "@/hooks/useDebounced";
import { api } from "@/lib/api";
import { boilerModelLabel } from "@/lib/labels";
import { formatDateTime, formatRelative } from "@/lib/utils";
import type { IssueDetail, IssueStatus } from "@/types";
import {
  Chip,
  DetailRow,
  DocumentCard,
  FaultTypeChips,
  IssueRow,
  MenuRow,
  SectionTitle,
  TechPage,
  errorText,
} from "@/tech/shared";

const FILTERS: { key: string; label: string; statuses?: IssueStatus[] }[] = [
  { key: "active", label: "Active", statuses: ["open", "in_progress"] },
  { key: "resolved", label: "Resolved", statuses: ["resolved", "closed"] },
  { key: "all", label: "All" },
];

export function TechIssuesPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState("active");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput, 300);
  const statuses = FILTERS.find((f) => f.key === filter)?.statuses;

  const issues = useInfiniteQuery({
    queryKey: ["issues", "tech", { filter, search }],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api.listIssues({ page: pageParam, page_size: 20, status: statuses, search: search || undefined }),
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });
  const items = issues.data?.pages.flatMap((p) => p.items) ?? [];
  const total = issues.data?.pages[0]?.total ?? 0;

  return (
    <TechPage
      title="My"
      accent="Issues"
      description="Cases you reported and their status."
      actions={
        <Button onClick={() => navigate("/issues/new")}>
          <PlusCircle />
          Add Issue
        </Button>
      }
    >
      <div className="relative">
        <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search HS-2026-00042, title, serial, site"
          className="h-10 pl-9"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Chip key={f.key} active={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label}
          </Chip>
        ))}
        <span className="ml-auto text-sm text-muted-foreground">{total} cases</span>
      </div>

      {issues.isLoading ? (
        <LoadingBlock />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="size-5" />}
          title={search ? "No cases match" : "No cases here"}
          description="Faults you report with Add Issue appear here."
          action={<Button onClick={() => navigate("/issues/new")}>Add Issue</Button>}
        />
      ) : (
        <Card className="divide-y divide-border p-1">
          {items.map((issue) => (
            <IssueRow key={issue.id} issue={issue} badges />
          ))}
        </Card>
      )}
      {issues.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" loading={issues.isFetchingNextPage} onClick={() => issues.fetchNextPage()}>
            Load more
          </Button>
        </div>
      )}
    </TechPage>
  );
}

export function TechIssuePage() {
  const { issueId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [resolving, setResolving] = useState(false);
  const [notes, setNotes] = useState("");

  const issue = useQuery({ queryKey: ["issue", issueId], queryFn: () => api.getIssue(issueId) });

  const update = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.updateIssue(issueId, payload),
    onSuccess: (updated: IssueDetail) => {
      queryClient.setQueryData(["issue", issueId], updated);
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["issue-stats"] });
      setResolving(false);
    },
    onError: (e) => toast.error("Could not update the case", errorText(e)),
  });

  const askAi = useMutation({
    mutationFn: (i: IssueDetail) =>
      api.createConversation({ issue_id: i.id, title: `${i.reference}: ${i.title}`.slice(0, 200) }),
    onSuccess: (conversation, i) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      queryClient.invalidateQueries({ queryKey: ["issue", issueId] });
      navigate(`/assistant/${conversation.id}`, { state: { draft: `${i.title}\n\n${i.description}` } });
    },
    onError: (e) => toast.error("Could not start the AI assistant", errorText(e)),
  });

  if (!issue.data) {
    return issue.isError ? (
      <div className="p-6">
        <EmptyState
          title="Case not found"
          description={errorText(issue.error)}
          action={<Button variant="outline" onClick={() => navigate("/issues")}>My Issues</Button>}
        />
      </div>
    ) : (
      <LoadingBlock />
    );
  }

  const i = issue.data;
  const active = i.status === "open" || i.status === "in_progress";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-8">
      <div className="space-y-2">
        <p className="font-mono text-sm text-muted-foreground">{i.reference}</p>
        <div className="flex gap-2">
          <IssueStatusBadge status={i.status} />
          <PriorityBadge priority={i.priority} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{i.title}</h1>
        <p className="text-sm whitespace-pre-wrap text-muted-foreground">{i.description}</p>
      </div>

      <Card className="divide-y divide-border px-5 py-2">
        <DetailRow label="Boiler model" value={i.boiler_model && boilerModelLabel(i.boiler_model)} />
        <DetailRow label="Fault type" value={i.fault_type?.name} />
        <DetailRow label="Serial number" value={i.serial_number} />
        <DetailRow label="Site" value={i.site_name} />
        <DetailRow
          label="Assistance"
          value={
            i.assistance_method === "ai_assistant"
              ? "AI Assistant"
              : i.assistance_method
                ? "Documentation"
                : null
          }
        />
        <DetailRow
          label="Reported"
          value={`${formatDateTime(i.created_at)}${i.reporter ? ` by ${i.reporter.full_name}` : ""}`}
        />
        <DetailRow label="Resolved" value={i.resolved_at && formatDateTime(i.resolved_at)} />
      </Card>

      {i.resolution_notes && (
        <Card className="border-primary/30 bg-primary/5 p-5">
          <p className="text-xs font-semibold tracking-wide text-primary uppercase">Resolution</p>
          <p className="mt-1 text-sm whitespace-pre-wrap">{i.resolution_notes}</p>
        </Card>
      )}

      {active && (
        <Card className="p-5">
          <FaultTypeChips
            value={i.fault_type?.id ?? null}
            onChange={(id) => update.mutate({ fault_type_id: id })}
            disabled={update.isPending}
          />
        </Card>
      )}

      {active && !resolving && (
        <div className="space-y-3">
          <SectionTitle title="Get help" />
          <Card className="p-1">
            <MenuRow
              icon={<Bot className="size-5" />}
              title="Ask AI about this case"
              subtitle="Start a conversation with the case details"
              onClick={() => !askAi.isPending && askAi.mutate(i)}
            />
            <MenuRow
              icon={<BookOpen className="size-5" />}
              title="Browse documentation"
              subtitle="Open manuals and attach the ones that help"
              to={`/documents?issueId=${i.id}${i.boiler_model ? `&boilerModelId=${i.boiler_model.id}` : ""}`}
            />
          </Card>
          <div className="flex flex-wrap gap-2">
            {i.status === "open" && (
              <Button variant="outline" loading={update.isPending} onClick={() => update.mutate({ status: "in_progress" })}>
                <Wrench />
                Start work
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setNotes(i.resolution_notes ?? "");
                setResolving(true);
              }}
            >
              <CheckCheck />
              Mark resolved
            </Button>
          </div>
        </div>
      )}

      {resolving && (
        <Card className="space-y-3 p-5">
          <p className="text-sm font-medium">How was it fixed?</p>
          <Textarea
            autoFocus
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Parts replaced, settings changed, the manual section that solved it"
          />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setResolving(false)}>
              Cancel
            </Button>
            <Button
              loading={update.isPending}
              onClick={() => update.mutate({ status: "resolved", resolution_notes: notes.trim() || null })}
            >
              Resolve
            </Button>
          </div>
        </Card>
      )}

      {!active && (
        <Button variant="outline" loading={update.isPending} onClick={() => update.mutate({ status: "open" })}>
          <RotateCcw />
          Reopen case
        </Button>
      )}

      <div className="space-y-3">
        <SectionTitle title={`AI conversations · ${i.conversations.length}`} />
        {i.conversations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No AI conversations for this case yet.</p>
        ) : (
          <Card className="p-1">
            {i.conversations.map((c) => (
              <Link
                key={c.id}
                to={`/assistant/${c.id}`}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-accent"
              >
                <MessagesSquare className="size-4 text-primary" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.title}</span>
                <span className="text-xs text-muted-foreground">
                  {formatRelative(c.last_message_at ?? c.created_at)}
                </span>
              </Link>
            ))}
          </Card>
        )}
      </div>

      <div className="space-y-3">
        <SectionTitle title={`Documents used · ${i.documents.length}`} />
        {i.documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Attach manuals from a document page while browsing for this case.
          </p>
        ) : (
          <div className="space-y-3">
            {i.documents.map((d) => (
              <DocumentCard key={d.id} document={d} issueId={i.id} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
