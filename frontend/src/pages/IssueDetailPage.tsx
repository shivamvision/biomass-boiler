import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  FileText,
  MessageSquare,
  Trash2,
  Unlink,
  User as UserIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { DocumentThumb } from "@/components/ApiImage";
import { IssueStatusBadge, PriorityBadge } from "@/components/IssueBadges";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form";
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
import { useAuth } from "@/context/AuthContext";
import { ApiError, api } from "@/lib/api";
import { useCategoryMeta } from "@/hooks/useCategories";
import {
  ASSISTANCE_METHOD_LABELS,
  ISSUE_PRIORITY_LABELS,
  ISSUE_STATUS_LABELS,
  boilerModelLabel,
} from "@/lib/labels";
import { cn, formatDateTime, formatRelative } from "@/lib/utils";
import type { IssueDetail, IssuePriority, IssueStatus } from "@/types";

export function IssueDetailPage() {
  const { issueId = "" } = useParams();
  const categoryMeta = useCategoryMeta();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isAdmin, user } = useAuth();

  const [openConversation, setOpenConversation] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const issueQuery = useQuery({
    queryKey: ["issue", issueId],
    queryFn: () => api.getIssue(issueId),
  });
  const issue = issueQuery.data;

  const onUpdated = (updated: IssueDetail) => {
    queryClient.setQueryData(["issue", issueId], updated);
    queryClient.invalidateQueries({ queryKey: ["issues"] });
    queryClient.invalidateQueries({ queryKey: ["issue-stats"] });
  };

  const unlink = useMutation({
    mutationFn: (documentId: string) => api.unlinkIssueDocument(issueId, documentId),
    onSuccess: (updated) => {
      toast.success("Document unlinked");
      onUpdated(updated);
    },
    onError: (e) => toast.error("Could not unlink", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteIssue(issueId),
    onSuccess: (response) => {
      toast.success(response.detail);
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["issue-stats"] });
      navigate("/issues");
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  if (issueQuery.isLoading) return <LoadingBlock label="Loading issue…" />;

  if (issueQuery.isError || !issue) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<AlertCircle className="size-5" />}
          title="Issue not found"
          description={asMessage(issueQuery.error) ?? "It may have been deleted."}
          action={
            <Button variant="outline" onClick={() => navigate("/issues")}>
              Back to Issues
            </Button>
          }
        />
      </div>
    );
  }

  const canEditLinks = isAdmin || issue.reporter?.id === user?.id;

  return (
    <div className="space-y-6 p-6">
      <Link
        to="/issues"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Issues
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0 space-y-1.5">
          <p className="font-mono text-xs text-muted-foreground">{issue.reference}</p>
          <h1 className="text-xl font-semibold tracking-tight">{issue.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <IssueStatusBadge status={issue.status} />
            <PriorityBadge priority={issue.priority} />
            {issue.boiler_model && (
              <Link to={`/documents?boiler_model=${issue.boiler_model.id}`}>
                <Badge variant="primary">{boilerModelLabel(issue.boiler_model)}</Badge>
              </Link>
            )}
          </div>
        </div>
        {isAdmin && (
          <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 />
            Delete
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent className="whitespace-pre-wrap break-words text-sm">
              {issue.description}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="size-4" />
                AI assistant conversations
              </CardTitle>
              <CardDescription>
                Threads the engineer opened with the assistant while diagnosing.
              </CardDescription>
            </CardHeader>
            {issue.conversations.length === 0 ? (
              <CardContent className="text-sm text-muted-foreground">
                No conversations linked to this issue.
              </CardContent>
            ) : (
              <div className="divide-y divide-border border-t border-border">
                {issue.conversations.map((conversation) => (
                  <button
                    key={conversation.id}
                    onClick={() => setOpenConversation(conversation.id)}
                    className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-accent/40"
                  >
                    <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {conversation.title}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatRelative(conversation.last_message_at ?? conversation.created_at)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="size-4" />
                Documents consulted
              </CardTitle>
              <CardDescription>
                Documentation the engineer opened from this issue in the mobile app.
              </CardDescription>
            </CardHeader>
            {issue.documents.length === 0 ? (
              <CardContent className="text-sm text-muted-foreground">
                No documents linked to this issue.
              </CardContent>
            ) : (
              <div className="divide-y divide-border border-t border-border">
                {issue.documents.map((doc) => (
                  <div key={doc.id} className="flex items-center gap-3 px-5 py-3">
                    <DocumentThumb doc={doc} className="h-10 w-8" />
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/documents/${doc.id}`}
                        className="block truncate text-sm font-medium hover:text-primary hover:underline"
                      >
                        {doc.title}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {categoryMeta(doc.category).label} · {doc.original_filename}
                      </p>
                    </div>
                    {canEditLinks && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => unlink.mutate(doc.id)}
                        disabled={unlink.isPending}
                        aria-label={`Unlink ${doc.title}`}
                        title="Unlink from this issue"
                      >
                        <Unlink />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {isAdmin && <TriageCard issue={issue} onUpdated={onUpdated} />}

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <Row
                label="Boiler model"
                value={issue.boiler_model ? boilerModelLabel(issue.boiler_model) : "—"}
              />
              <Row label="Fault type" value={issue.fault_type?.name ?? "Not categorised"} />
              <Row label="Serial number" value={issue.serial_number ?? "—"} />
              <Row label="Site" value={issue.site_name ?? "—"} />
              <Row
                label="Assistance"
                value={
                  issue.assistance_method
                    ? ASSISTANCE_METHOD_LABELS[issue.assistance_method]
                    : "Not chosen yet"
                }
              />
              <Row label="Reported by" value={issue.reporter?.full_name ?? "Unknown"} />
              <Row label="Reported at" value={formatDateTime(issue.created_at)} />
              <Row label="Last updated" value={formatDateTime(issue.updated_at)} />
              <Row label="Resolved at" value={formatDateTime(issue.resolved_at)} />
            </CardContent>
          </Card>

          {!isAdmin && issue.resolution_notes && (
            <Card>
              <CardHeader>
                <CardTitle>Resolution notes</CardTitle>
              </CardHeader>
              <CardContent className="whitespace-pre-wrap text-sm text-muted-foreground">
                {issue.resolution_notes}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {openConversation && (
        <ConversationDialog
          conversationId={openConversation}
          onClose={() => setOpenConversation(null)}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        title={`Delete ${issue.reference}?`}
        message="The issue is removed permanently. Linked conversations and documents are kept."
      />
    </div>
  );
}

function TriageCard({
  issue,
  onUpdated,
}: {
  issue: IssueDetail;
  onUpdated: (issue: IssueDetail) => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<IssueStatus>(issue.status);
  const [priority, setPriority] = useState<IssuePriority>(issue.priority);
  const [faultTypeId, setFaultTypeId] = useState(issue.fault_type?.id ?? "");
  const [notes, setNotes] = useState(issue.resolution_notes ?? "");

  const { data: faultTypes = [] } = useQuery({
    queryKey: ["fault-types"],
    queryFn: () => api.listFaultTypes(),
  });

  // Re-sync when the server copy changes (e.g. after saving).
  useEffect(() => {
    setStatus(issue.status);
    setPriority(issue.priority);
    setFaultTypeId(issue.fault_type?.id ?? "");
    setNotes(issue.resolution_notes ?? "");
  }, [issue.status, issue.priority, issue.fault_type?.id, issue.resolution_notes]);

  const dirty =
    status !== issue.status ||
    priority !== issue.priority ||
    faultTypeId !== (issue.fault_type?.id ?? "") ||
    notes.trim() !== (issue.resolution_notes ?? "").trim();

  const save = useMutation({
    mutationFn: () =>
      api.updateIssue(issue.id, {
        status,
        priority,
        fault_type_id: faultTypeId || null,
        resolution_notes: notes.trim() || null,
      }),
    onSuccess: (updated) => {
      toast.success(`${updated.reference} updated`);
      onUpdated(updated);
      // The dashboard's "most common faults" ranking changes with this.
      queryClient.invalidateQueries({ queryKey: ["fault-stats"] });
      queryClient.invalidateQueries({ queryKey: ["fault-types"] });
    },
    onError: (e) => toast.error("Could not save", asMessage(e)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Triage</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status" htmlFor="issue-status">
            <Select
              id="issue-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as IssueStatus)}
            >
              {Object.entries(ISSUE_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="issue-priority">
            <Select
              id="issue-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as IssuePriority)}
            >
              {Object.entries(ISSUE_PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field
          label="Fault type"
          htmlFor="issue-fault-type"
          hint="Drives “Most common faults” on the dashboard."
        >
          <Select
            id="issue-fault-type"
            value={faultTypeId}
            onChange={(e) => setFaultTypeId(e.target.value)}
          >
            <option value="">Not categorised</option>
            {faultTypes.map((fault) => (
              <option key={fault.id} value={fault.id}>
                {fault.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Resolution notes" htmlFor="issue-notes">
          <Textarea
            id="issue-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="What fixed it, parts replaced, follow-up needed…"
          />
        </Field>
        <Button
          className="w-full"
          onClick={() => save.mutate()}
          loading={save.isPending}
          disabled={!dirty}
        >
          Save changes
        </Button>
      </CardContent>
    </Card>
  );
}

function ConversationDialog({
  conversationId,
  onClose,
}: {
  conversationId: string;
  onClose: () => void;
}) {
  const conversationQuery = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: () => api.getConversation(conversationId),
  });
  const conversation = conversationQuery.data;

  return (
    <Dialog
      open
      onClose={onClose}
      title={conversation?.title ?? "Conversation"}
      description={
        conversation
          ? `${conversation.message_count} message(s)${
              conversation.boiler_model
                ? ` · ${boilerModelLabel(conversation.boiler_model)}`
                : ""
            }`
          : undefined
      }
      size="xl"
    >
      {conversationQuery.isLoading ? (
        <LoadingBlock label="Loading conversation…" />
      ) : conversationQuery.isError || !conversation ? (
        <EmptyState
          icon={<AlertCircle className="size-5" />}
          title="Could not load this conversation"
          description={asMessage(conversationQuery.error)}
        />
      ) : conversation.messages.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="size-5" />}
          title="No messages yet"
          description="The engineer opened this conversation but has not asked anything."
        />
      ) : (
        <div className="space-y-4">
          {conversation.messages.map((message) => {
            const fromUser = message.role === "user";
            return (
              <div key={message.id} className={cn("flex gap-3", fromUser && "flex-row-reverse")}>
                <div
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full",
                    fromUser ? "bg-muted" : "bg-primary/12 text-primary",
                  )}
                >
                  {fromUser ? <UserIcon className="size-4" /> : <Bot className="size-4" />}
                </div>
                <div
                  className={cn(
                    "min-w-0 max-w-[85%] space-y-2 rounded-lg border border-border p-3",
                    fromUser ? "bg-muted/50" : "bg-card",
                  )}
                >
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium">{fromUser ? "Engineer" : "Assistant"}</span>
                    <span>· {formatDateTime(message.created_at)}</span>
                    {message.model && <span>· {message.model}</span>}
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {message.content}
                  </p>
                  {message.sources.length > 0 && (
                    <div className="space-y-1 border-t border-border pt-2">
                      <p className="text-xs font-medium text-muted-foreground">Sources</p>
                      <ol className="space-y-0.5">
                        {message.sources.map((source, index) => (
                          <li key={source.chunk_id} className="text-xs">
                            <span className="text-muted-foreground">[{index + 1}]</span>{" "}
                            <Link
                              to={`/documents/${source.document_id}`}
                              className="hover:text-primary hover:underline"
                            >
                              {source.document_title}
                            </Link>
                            {source.page_number && (
                              <span className="text-muted-foreground">
                                , page {source.page_number}
                              </span>
                            )}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Dialog>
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
