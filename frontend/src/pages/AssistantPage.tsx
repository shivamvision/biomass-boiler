import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Factory,
  Leaf,
  MessageSquarePlus,
  MessagesSquare,
  Pencil,
  RefreshCw,
  Search as SearchIcon,
  SendHorizontal,
  Settings2,
  Trash2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { forwardRef, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { Markdown } from "@/components/assistant/Markdown";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { useDebounced } from "@/hooks/useDebounced";
import { ApiError, api } from "@/lib/api";
import { boilerModelLabel } from "@/lib/labels";
import { cn, formatRelative } from "@/lib/utils";
import type { Conversation, ConversationDetail } from "@/types";

const TOPICS: { title: string; subtitle: string; prompt: string; icon: LucideIcon }[] = [
  { title: "Troubleshooting", subtitle: "Solve faults quickly", prompt: "My boiler shows this problem: ", icon: Wrench },
  { title: "Maintenance", subtitle: "Service steps and intervals", prompt: "What maintenance does this boiler need and how often: ", icon: Settings2 },
  { title: "Manuals & settings", subtitle: "Parameters, wiring, installation", prompt: "How do I set ", icon: BookOpen },
  { title: "Product information", subtitle: "The HERZ boiler range", prompt: "Tell me about the HERZ boiler range and which model suits ", icon: Factory },
  { title: "Efficiency & emissions", subtitle: "Fuel, combustion, flue gas", prompt: "How can I reduce emissions and fuel use on ", icon: Leaf },
  { title: "Ask anything", subtitle: "Get an instant answer", prompt: "", icon: MessagesSquare },
];

const QUESTIONS = [
  "Why is my boiler not starting?",
  "How do I clean the burner?",
  "What does error code E05 mean?",
  "How often should the ash container be emptied?",
  "What pellet quality does the boiler need?",
  "How do I reset the boiler after a lockout?",
  "Why is the flue gas temperature too high?",
  "How do I check the ignition element?",
  "What is the annual service checklist?",
  "Why does the boiler not reach the set temperature?",
  "How do I bleed air from the heating circuit?",
  "How often should the heat exchanger be cleaned?",
];
const SHOWN = 4;

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : String(e));

/** The mobile app's AI assistant for technicians: conversations on the left, the chat on the right. */
export function AssistantPage() {
  const { conversationId } = useParams();

  return (
    <div className="flex h-full min-h-0">
      {/* On narrow screens the list and the chat take turns. */}
      <ConversationList
        activeId={conversationId}
        className={conversationId ? "hidden md:flex" : "flex max-md:w-full max-md:border-r-0"}
      />
      <section className={cn("min-w-0 flex-1 flex-col", conversationId ? "flex" : "hidden md:flex")}>
        {conversationId ? <ChatView key={conversationId} id={conversationId} /> : <Welcome />}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conversation history
// ---------------------------------------------------------------------------

function ConversationList({ activeId, className }: { activeId?: string; className?: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput, 300);
  const [deleting, setDeleting] = useState<Conversation | null>(null);

  const conversations = useQuery({
    queryKey: ["conversations", { search }],
    queryFn: () => api.listConversations({ page_size: 100, search: search || undefined }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteConversation(id),
    onSuccess: (_, id) => {
      toast.success("Conversation deleted");
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      if (id === activeId) navigate("/assistant");
    },
    onError: (e) => toast.error("Could not delete", errorText(e)),
  });

  const items = conversations.data?.items ?? [];

  return (
    <aside className={cn("w-72 shrink-0 flex-col border-r border-border bg-card", className)}>
      <div className="space-y-2 border-b border-border p-3">
        <Button className="w-full" onClick={() => navigate("/assistant")}>
          <MessageSquarePlus />
          New chat
        </Button>
        <div className="relative">
          <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search conversations"
            className="pl-8"
          />
        </div>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto p-2">
        {conversations.isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            {search ? "No conversations match." : "Your conversations will appear here."}
          </p>
        ) : (
          items.map((c) => (
            <div
              key={c.id}
              className={cn(
                "group relative rounded-md",
                c.id === activeId ? "bg-primary/10" : "hover:bg-accent",
              )}
            >
              <Link to={`/assistant/${c.id}`} className="block px-3 py-2 pr-9">
                <p className={cn("truncate text-sm font-medium", c.id === activeId && "text-primary")}>
                  {c.title}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatRelative(c.last_message_at ?? c.created_at)}
                  {c.boiler_model ? ` · ${c.boiler_model.name}` : ""}
                </p>
              </Link>
              <button
                onClick={() => setDeleting(c)}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive focus:opacity-100 max-md:opacity-100"
                title="Delete conversation"
                aria-label={`Delete ${c.title}`}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        destructive
        confirmLabel="Delete"
        title="Delete this conversation?"
        message={`"${deleting?.title ?? ""}" and all its messages will be deleted. This cannot be undone.`}
      />
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Start screen
// ---------------------------------------------------------------------------

function Welcome() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [boilerModelId, setBoilerModelId] = useState("");
  const [offset, setOffset] = useState(0);
  const composer = useRef<HTMLTextAreaElement>(null);

  const { data: models } = useQuery({
    queryKey: ["boiler-models", "filter-options"],
    queryFn: () => api.listBoilerModels({ page_size: 200, sort: "name" }),
  });

  const start = useMutation({
    mutationFn: (question: string) =>
      api.createConversation({
        title: question.slice(0, 80),
        boiler_model_id: boilerModelId || undefined,
      }),
    onSuccess: (conversation, question) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      // The chat view asks `send` once on arrival, so a failed answer can be retried there.
      navigate(`/assistant/${conversation.id}`, { state: { send: question } });
    },
    onError: (e) => toast.error("Could not start the conversation", errorText(e)),
  });

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (trimmed && !start.isPending) start.mutate(trimmed);
  };

  const shown = Array.from({ length: SHOWN }, (_, i) => QUESTIONS[(offset + i) % QUESTIONS.length]);
  const firstName = user?.full_name?.split(" ")[0];

  return (
    <>
      <div className="scrollbar-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-8 px-6 py-10">
          <div className="flex items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <Bot className="size-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold tracking-tight">
                Hello{firstName ? ` ${firstName}` : ""}, I'm your{" "}
                <span className="text-primary">HERZ assistant</span>
              </h1>
              <p className="text-sm text-muted-foreground">
                Ask about faults, error codes, settings or maintenance. Answers come straight from the
                HERZ technical documentation.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold">How can I help?</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {TOPICS.map(({ title, subtitle, prompt, icon: Icon }) => (
                <button
                  key={title}
                  onClick={() => {
                    setInput(prompt);
                    composer.current?.focus();
                  }}
                  className="flex items-start gap-3 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5"
                >
                  <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{title}</span>
                    <span className="block text-xs text-muted-foreground">{subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Suggested questions</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOffset((o) => (o + SHOWN) % QUESTIONS.length)}
              >
                <RefreshCw />
                More
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {shown.map((question) => (
                <button
                  key={question}
                  onClick={() => ask(question)}
                  disabled={start.isPending}
                  className="rounded-lg border border-border bg-card px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-60"
                >
                  {question}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-border bg-card">
        <div className="mx-auto max-w-3xl space-y-2 px-6 py-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Factory className="size-3.5" />
            <span>Boiler model</span>
            <Select
              value={boilerModelId}
              onChange={(e) => setBoilerModelId(e.target.value)}
              className="h-7 w-auto max-w-64 text-xs"
            >
              <option value="">Any model</option>
              {models?.items.map((m) => (
                <option key={m.id} value={m.id}>
                  {boilerModelLabel(m)}
                </option>
              ))}
            </Select>
          </div>
          <Composer
            ref={composer}
            value={input}
            onChange={setInput}
            onSend={() => ask(input)}
            busy={start.isPending}
          />
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

function ChatView({ id }: { id: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const bottom = useRef<HTMLDivElement>(null);

  const conversation = useQuery({
    queryKey: ["conversation", id],
    queryFn: () => api.getConversation(id),
  });

  // Diagnose and a case page hand over a draft: shown in the box, not sent.
  const [input, setInput] = useState(
    () => (location.state as { draft?: string } | null)?.draft ?? "",
  );
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ question: string; message: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: (question: string) => api.sendMessage(id, question),
    onMutate: (question) => {
      setPending(question);
      setFailed(null);
      setInput("");
    },
    onSuccess: (exchange) => {
      queryClient.setQueryData<ConversationDetail>(["conversation", id], (old) =>
        old
          ? {
              ...old,
              messages: [...old.messages, exchange.user_message, exchange.assistant_message],
              message_count: old.message_count + 2,
              last_message_at: exchange.assistant_message.created_at,
            }
          : old,
      );
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (error, question) => {
      // Nothing is saved on failure: give the question back so it can be retried.
      setFailed({ question, message: errorText(error) });
      setInput((current) => current || question);
    },
    onSettled: () => setPending(null),
  });

  const rename = useMutation({
    mutationFn: (title: string) => api.updateConversation(id, { title }),
    onSuccess: () => {
      setRenaming(null);
      queryClient.invalidateQueries({ queryKey: ["conversation", id] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (e) => toast.error("Could not rename", errorText(e)),
  });

  // A question carried over from the start screen is asked once, when the empty thread loads.
  const autoSent = useRef(false);
  const carried = (location.state as { send?: string } | null)?.send;
  useEffect(() => {
    if (!carried || autoSent.current || !conversation.data) return;
    autoSent.current = true;
    navigate(location.pathname, { replace: true, state: null });
    if (conversation.data.messages.length === 0) send.mutate(carried);
  }, [carried, conversation.data, navigate, location.pathname, send]);

  const messages = conversation.data?.messages ?? [];
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pending, failed]);

  const submit = (text = input) => {
    const question = text.trim();
    if (question && !send.isPending) send.mutate(question);
  };

  if (!conversation.data) {
    return conversation.isError ? (
      <div className="p-6">
        <EmptyState
          title="Conversation not found"
          description={errorText(conversation.error)}
          action={
            <Button variant="outline" onClick={() => navigate("/assistant")}>
              Back to the assistant
            </Button>
          }
        />
      </div>
    ) : (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const data = conversation.data;
  return (
    <>
      <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-2.5">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={() => navigate("/assistant")}
          aria-label="Back to conversations"
        >
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          {renaming !== null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (renaming.trim()) rename.mutate(renaming.trim());
              }}
              className="flex gap-2"
            >
              <Input
                autoFocus
                value={renaming}
                onChange={(e) => setRenaming(e.target.value)}
                maxLength={200}
                className="h-8"
              />
              <Button size="sm" type="submit" loading={rename.isPending}>
                Save
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-sm font-semibold">{data.title}</h1>
              <button
                onClick={() => setRenaming(data.title)}
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                title="Rename"
                aria-label="Rename conversation"
              >
                <Pencil className="size-3.5" />
              </button>
            </div>
          )}
          {(data.boiler_model || data.issue) && (
            <p className="truncate text-xs text-muted-foreground">
              {data.issue && (
                <Link to={`/issues/${data.issue.id}`} className="hover:text-primary hover:underline">
                  {data.issue.reference} · {data.issue.title}
                </Link>
              )}
              {data.issue && data.boiler_model && "  |  "}
              {data.boiler_model && boilerModelLabel(data.boiler_model)}
            </p>
          )}
        </div>
      </header>

      <div className="scrollbar-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-5 px-6 py-6">
          {messages.length === 0 && !pending && !failed && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Ask your first question below.
            </p>
          )}
          {messages.map((m) =>
            m.role === "user" ? (
              <UserBubble key={m.id} text={m.content} />
            ) : (
              <AssistantBubble key={m.id}>
                <Markdown text={m.content} />
              </AssistantBubble>
            ),
          )}
          {pending && (
            <>
              <UserBubble text={pending} />
              <AssistantBubble>
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner className="size-4" />
                  Looking through the documentation…
                </span>
              </AssistantBubble>
            </>
          )}
          {failed && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
              <p className="font-medium text-destructive">The assistant couldn't answer.</p>
              <p className="text-muted-foreground">{failed.message}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => submit(failed.question)}
              >
                <RefreshCw />
                Try again
              </Button>
            </div>
          )}
          <div ref={bottom} />
        </div>
      </div>

      <div className="border-t border-border bg-card">
        <div className="mx-auto max-w-3xl px-6 py-3">
          <Composer
            value={input}
            onChange={setInput}
            onSend={() => submit()}
            busy={send.isPending}
            autoFocus
          />
        </div>
      </div>
    </>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm whitespace-pre-wrap text-primary-foreground">
        {text}
      </div>
    </div>
  );
}

function AssistantBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary">
        <Bot className="size-4" />
      </div>
      <div className="max-w-[85%] min-w-0 rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-3">
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message box: Enter sends, Shift+Enter adds a line.
// ---------------------------------------------------------------------------

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  busy: boolean;
  autoFocus?: boolean;
}

const Composer = forwardRef<HTMLTextAreaElement, ComposerProps>(function Composer(
  { value, onChange, onSend, busy, autoFocus },
  ref,
) {
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onSend();
    }
  };
  return (
    <div className="flex items-end gap-2 rounded-xl border border-border bg-background p-2 focus-within:border-primary/60">
      <textarea
        ref={ref}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        rows={Math.min(6, Math.max(1, value.split("\n").length))}
        maxLength={4000}
        placeholder="Ask about a fault, error code, setting or maintenance task…"
        className="max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
      />
      <Button
        size="icon"
        onClick={onSend}
        disabled={!value.trim() || busy}
        loading={busy}
        aria-label="Send"
      >
        {!busy && <SendHorizontal />}
      </Button>
    </div>
  );
});
