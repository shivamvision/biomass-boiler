import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText, MessageSquareText, Search, Sparkles } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { FolderSelect } from "@/components/Folders";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import {
  Badge,
  Card,
  CardContent,
  EmptyState,
  LoadingBlock,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import { buildFolderTree } from "@/lib/folders";
import { cn } from "@/lib/utils";
import type { AskResponse, SearchHit, SearchResponse } from "@/types";

type Mode = "search" | "ask";

export function SearchPage() {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("search");
  const [queryText, setQueryText] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [askResult, setAskResult] = useState<AskResponse | null>(null);

  const { data: collections = [] } = useQuery({
    queryKey: ["collections"],
    queryFn: api.listCollections,
  });
  const tree = useMemo(() => buildFolderTree(collections), [collections]);

  const run = useMutation({
    mutationFn: async () => {
      const payload = {
        query: queryText.trim(),
        limit: mode === "ask" ? 8 : 15,
        collection_id: collectionId || undefined,
      };
      return mode === "search"
        ? ({ kind: "search", data: await api.search(payload) } as const)
        : ({ kind: "ask", data: await api.ask(payload) } as const);
    },
    onSuccess: (result) => {
      if (result.kind === "search") {
        setSearchResult(result.data);
        setAskResult(null);
      } else {
        setAskResult(result.data);
        setSearchResult(null);
      }
    },
    onError: (error) => {
      const message = error instanceof ApiError ? error.message : undefined;
      toast.error(
        mode === "ask" ? "Could not generate an answer" : "Search failed",
        message,
      );
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (queryText.trim()) run.mutate();
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Search & Ask"
        description="Semantic search across every indexed chunk, or a grounded answer with citations."
      />

      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            <ModeButton
              active={mode === "search"}
              onClick={() => setMode("search")}
              icon={<Search className="size-4" />}
              label="Semantic search"
            />
            <ModeButton
              active={mode === "ask"}
              onClick={() => setMode("ask")}
              icon={<Sparkles className="size-4" />}
              label="Ask the corpus"
            />
          </div>

          <form onSubmit={onSubmit} className="flex flex-wrap gap-2">
            <Input
              className="min-w-64 flex-1"
              placeholder={
                mode === "search"
                  ? "e.g. maximum permitted flue gas temperature"
                  : "e.g. what moisture content is acceptable for wood chip fuel?"
              }
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
            />
            {/* A folder filter covers that folder and every subfolder. */}
            <FolderSelect
              className="w-56"
              tree={tree}
              value={collectionId}
              onChange={setCollectionId}
              rootLabel="All folders"
            />
            <Button type="submit" loading={run.isPending} disabled={!queryText.trim()}>
              {mode === "search" ? "Search" : "Ask"}
            </Button>
          </form>

          <p className="text-xs text-muted-foreground">
            {mode === "search"
              ? "Ranked by cosine similarity over pgvector. Only documents with status “Ready” are searchable."
              : "Answers are generated strictly from retrieved excerpts and cite them by number."}
          </p>
        </CardContent>
      </Card>

      {run.isPending && (
        <LoadingBlock
          label={mode === "ask" ? "Retrieving and reasoning…" : "Searching…"}
        />
      )}

      {askResult && (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <MessageSquareText className="size-4" />
              Answered by {askResult.provider} · {askResult.model}
            </div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed">
              {askResult.answer}
            </div>
            {askResult.sources.length > 0 && (
              <div className="space-y-2 border-t border-border pt-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Sources
                </p>
                {askResult.sources.map((hit, index) => (
                  <HitCard key={hit.chunk_id} hit={hit} index={index + 1} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {searchResult && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {searchResult.hits.length} result{searchResult.hits.length === 1 ? "" : "s"} in{" "}
            {searchResult.took_ms} ms
          </p>
          {searchResult.hits.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Search className="size-5" />}
                title="No matches"
                description="Nothing in the indexed corpus is close to that query. Try different wording, or check that your documents finished indexing."
              />
            </Card>
          ) : (
            searchResult.hits.map((hit, index) => (
              <HitCard key={hit.chunk_id} hit={hit} index={index + 1} />
            ))
          )}
        </div>
      )}
    </div>
  );
}

function ModeButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
        active ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function HitCard({ hit, index }: { hit: SearchHit; index: number }) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={`/documents/${hit.document_id}`}
          className="flex min-w-0 items-center gap-2 text-sm font-medium hover:text-primary hover:underline"
        >
          <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted text-xs">
            {index}
          </span>
          <FileText className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{hit.document_title}</span>
        </Link>
        <div className="flex items-center gap-2">
          {hit.page_number && <Badge variant="outline">page {hit.page_number}</Badge>}
          <Badge variant="primary">{(hit.score * 100).toFixed(0)}%</Badge>
        </div>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
        {hit.content}
      </p>
    </Card>
  );
}
