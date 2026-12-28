import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ExternalLink,
  FileText,
  Flame,
  Heart,
  Lightbulb,
  Paperclip,
  Search as SearchIcon,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { BoilerModelPhoto, CategoryBadge, DocumentThumb } from "@/components/ApiImage";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, Card, EmptyState, LoadingBlock, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useApiImage } from "@/hooks/useApiImage";
import { useDocumentCategories } from "@/hooks/useCategories";
import { useDebounced } from "@/hooks/useDebounced";
import { api } from "@/lib/api";
import { boilerModelLabel, isImageDocument, outputRangeLabel } from "@/lib/labels";
import { formatBytes, formatDate, formatRelative } from "@/lib/utils";
import type { IssueDetail } from "@/types";
import {
  BoilerModelField,
  Chip,
  DocumentCard,
  IssueRow,
  SectionTitle,
  TechPage,
  errorText,
  openDocumentFile,
  useFavorites,
} from "@/tech/shared";

const PAGE_SIZE = 20;
const SORTS = [
  { value: "popular", label: "Most popular" },
  { value: "updated_at", label: "Recently updated" },
  { value: "title", label: "Title A–Z" },
];

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

export function TechDocumentsPage() {
  const [params, setParams] = useSearchParams();
  const issueId = params.get("issueId") ?? undefined;
  const category = params.get("category") ?? "";
  const sort = params.get("sort") ?? "popular";
  const modelId = params.get("boilerModelId") ?? "";
  const [searchInput, setSearchInput] = useState(params.get("q") ?? "");
  const search = useDebounced(searchInput, 300);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if ((params.get("q") ?? "") !== search) setParam("q", search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data: categories = [] } = useDocumentCategories();
  const model = useQuery({
    queryKey: ["boiler-model", modelId],
    queryFn: () => api.getBoilerModel(modelId),
    enabled: Boolean(modelId),
  });
  const issue = useQuery({
    queryKey: ["issue", issueId],
    queryFn: () => api.getIssue(issueId!),
    enabled: Boolean(issueId),
  });

  const documents = useInfiniteQuery({
    queryKey: ["tech-documents", { search, category, modelId, sort }],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api.listDocuments({
        page: pageParam,
        page_size: PAGE_SIZE,
        status: "ready",
        search: search || undefined,
        category: category || undefined,
        boiler_model_id: modelId || undefined,
        include_general: modelId ? true : undefined,
        sort,
        order: sort === "title" ? "asc" : "desc",
      }),
    getNextPageParam: (last) =>
      last.page * last.page_size < last.total ? last.page + 1 : undefined,
  });

  const items = documents.data?.pages.flatMap((p) => p.items) ?? [];
  const total = documents.data?.pages[0]?.total;
  const filtered = Boolean(search || category || modelId);

  return (
    <TechPage
      wide
      title="Technical"
      accent="Documentation"
      description="Access manuals, guides, diagrams and technical documents for all HERZ boiler models."
    >
      {issue.data && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <p className="font-semibold text-primary">Diagnosing {issue.data.reference}</p>
          <p className="text-muted-foreground">Open a document, then attach it to the case if it helps.</p>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-64 flex-1">
          <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search manuals, documents, error codes..."
            className="h-10 pl-9"
          />
        </div>
        <div className="w-64">
          <BoilerModelField
            label="Model"
            showMyBoilers={false}
            value={
              model.data && modelId
                ? { id: model.data.id, name: model.data.name, model_number: model.data.model_number }
                : null
            }
            onChange={({ model: m }) => setParam("boilerModelId", m?.id ?? "")}
          />
        </div>
        <Select value={sort} onChange={(e) => setParam("sort", e.target.value)} className="h-10 w-48">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip active={!category} onClick={() => setParam("category", "")}>
          <FileText className="size-3.5" />
          All Documents
        </Chip>
        {categories
          .filter((c) => c.value !== "other")
          .map((c) => (
            <Chip
              key={c.value}
              active={category === c.value}
              onClick={() => setParam("category", category === c.value ? "" : c.value)}
            >
              {c.label}
            </Chip>
          ))}
      </div>

      <SectionTitle
        title={filtered && total !== undefined ? `${total} documents` : "Popular Documents"}
        action={
          modelId && model.data ? (
            <button
              type="button"
              onClick={() => setParam("boilerModelId", "")}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary"
            >
              <Flame className="size-3.5" />
              Model: {boilerModelLabel(model.data)}
              <X className="size-3.5" />
            </button>
          ) : null
        }
      />

      {documents.isLoading ? (
        <LoadingBlock />
      ) : documents.isError ? (
        <EmptyState
          title="Something went wrong"
          description={errorText(documents.error)}
          action={<Button variant="outline" onClick={() => documents.refetch()}>Try again</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-5" />}
          title="No documents found"
          description="Try another category or search term."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((d) => (
            <DocumentCard key={d.id} document={d} issueId={issueId} />
          ))}
        </div>
      )}
      {documents.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" loading={documents.isFetchingNextPage} onClick={() => documents.fetchNextPage()}>
            Load more
          </Button>
        </div>
      )}
    </TechPage>
  );
}

// ---------------------------------------------------------------------------
// One document
// ---------------------------------------------------------------------------

export function TechDocumentPage() {
  const { documentId = "" } = useParams();
  const [params] = useSearchParams();
  const issueId = params.get("issueId") ?? undefined;
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const favorites = useFavorites();
  const [opening, setOpening] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const doc = useQuery({ queryKey: ["document", documentId], queryFn: () => api.getDocument(documentId) });
  const issue = useQuery({
    queryKey: ["issue", issueId],
    queryFn: () => api.getIssue(issueId!),
    enabled: Boolean(issueId),
  });

  // Count the visit once, like the app, so it shows under Recently Viewed.
  const recorded = useRef(false);
  useEffect(() => {
    if (!doc.data || recorded.current) return;
    recorded.current = true;
    api
      .recordView(documentId)
      .then(() => queryClient.invalidateQueries({ queryKey: ["recently-viewed"] }))
      .catch(() => undefined);
  }, [doc.data, documentId, queryClient]);

  const attach = useMutation({
    mutationFn: () => api.linkIssueDocument(issueId!, documentId),
    onSuccess: (updated: IssueDetail) => {
      queryClient.setQueryData(["issue", issueId], updated);
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      toast.success("Attached to case");
    },
    onError: (e) => toast.error("Could not attach", errorText(e)),
  });

  const imagePreview = useApiImage(doc.data && isImageDocument(doc.data) ? doc.data.thumbnail_url : null);

  if (!doc.data) {
    return doc.isError ? (
      <div className="p-6">
        <EmptyState
          title="Document not found"
          description={errorText(doc.error)}
          action={<Button variant="outline" onClick={() => navigate(-1)}>Go back</Button>}
        />
      </div>
    ) : (
      <LoadingBlock />
    );
  }

  const d = doc.data;
  const favorite = favorites.isDocument(d.id);
  const attached = issue.data?.documents.some((x) => x.id === d.id) ?? false;
  const preview = d.text_preview ?? "";

  const open = async () => {
    setOpening(true);
    try {
      await openDocumentFile(d.id);
    } catch (e) {
      toast.error("Could not open the file", errorText(e));
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-8">
      {imagePreview && (
        <button type="button" onClick={open} className="block w-full overflow-hidden rounded-xl border border-border bg-muted">
          <img src={imagePreview} alt="" className="mx-auto max-h-[60vh] object-contain" />
        </button>
      )}

      <div className="flex gap-5">
        {!isImageDocument(d) && <DocumentThumb doc={d} className="h-36 w-28" />}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start gap-3">
            <h1 className="flex-1 text-2xl font-semibold tracking-tight">{d.title}</h1>
            <button
              type="button"
              onClick={() => favorites.setDocument(d.id, !favorite)}
              className="rounded-full p-2 hover:bg-accent"
              aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
              title={favorite ? "Remove from favorites" : "Add to favorites"}
            >
              <Heart className={favorite ? "size-5 fill-red-500 text-red-500" : "size-5 text-muted-foreground"} />
            </button>
          </div>
          <CategoryBadge category={d.category} />
          <p className="text-sm text-muted-foreground">
            {d.extension.toUpperCase()} • {formatBytes(d.size_bytes)}
            {d.page_count ? ` • ${d.page_count} pages` : ""}
          </p>
          <p className="text-sm text-muted-foreground">
            Updated {formatDate(d.updated_at)}
            {d.version > 1 ? ` • Version ${d.version}` : ""}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {d.boiler_models.length === 0 ? (
              <span className="text-sm text-muted-foreground">For all HERZ boiler models</span>
            ) : (
              d.boiler_models.map((m) => (
                <Link
                  key={m.id}
                  to={`/models/${m.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/20"
                >
                  <Flame className="size-3.5" />
                  {m.name}
                </Link>
              ))
            )}
          </div>
        </div>
      </div>

      {issueId && issue.data && (
        <Card className="flex flex-wrap items-center gap-4 border-primary/30 bg-primary/5 p-5">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {attached ? "Attached to case" : `Attach to case ${issue.data.reference}`}
            </p>
            <p className="text-sm text-muted-foreground">
              {attached
                ? "This document is attached to the case."
                : "Did this document help? Attach it so the HERZ team can see what you used."}
            </p>
          </div>
          <Button disabled={attached} loading={attach.isPending} onClick={() => attach.mutate()}>
            {attached ? <Check /> : <Paperclip />}
            {attached ? "Attached to case" : "Attach to case"}
          </Button>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={open} loading={opening}>
          <ExternalLink />
          {isImageDocument(d) ? "Open full size" : "Open Document"}
        </Button>
        {!issueId && (
          <Button
            size="lg"
            variant="ghost"
            onClick={() =>
              navigate(
                `/issues/new?documentId=${d.id}${d.boiler_models[0] ? `&modelId=${d.boiler_models[0].id}` : ""}`,
              )
            }
          >
            Report an issue with this document
          </Button>
        )}
      </div>

      {d.description && <Card className="p-5 text-sm whitespace-pre-wrap">{d.description}</Card>}

      {d.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {d.tags.map((t) => (
            <Badge key={t} variant="outline">
              #{t}
            </Badge>
          ))}
        </div>
      )}

      {preview && (
        <Card className="space-y-3 p-5">
          <SectionTitle title="Read in app" />
          <p className="text-sm leading-6 whitespace-pre-wrap select-text">
            {expanded || preview.length <= 1200 ? preview : `${preview.slice(0, 1200)}…`}
          </p>
          {preview.length > 1200 && (
            <button type="button" onClick={() => setExpanded((x) => !x)} className="text-sm font-medium text-primary hover:underline">
              {expanded ? "Show less" : "Show more"}
            </button>
          )}
          <p className="text-xs text-muted-foreground">
            Text excerpt for quick reading. Open the document for diagrams and full formatting.
          </p>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Favorites and recently viewed
// ---------------------------------------------------------------------------

export function TechFavoritesPage() {
  const [tab, setTab] = useState<"documents" | "models">("documents");
  const favorites = useFavorites();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["favorites"],
    queryFn: () => api.favorites(),
  });
  const docs = (data?.documents ?? []).filter((d) => favorites.isDocument(d.id));
  const models = (data?.boiler_models ?? []).filter((m) => favorites.isModel(m.id));

  return (
    <TechPage title="Favorites">
      <div className="flex gap-2">
        <Chip active={tab === "documents"} onClick={() => setTab("documents")}>
          <FileText className="size-3.5" />
          Documents{data ? ` · ${docs.length}` : ""}
        </Chip>
        <Chip active={tab === "models"} onClick={() => setTab("models")}>
          <Flame className="size-3.5" />
          Boiler Models{data ? ` · ${models.length}` : ""}
        </Chip>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : isError ? (
        <EmptyState
          title="Something went wrong"
          description={errorText(error)}
          action={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
        />
      ) : tab === "documents" ? (
        docs.length === 0 ? (
          <EmptyState
            icon={<Heart className="size-5" />}
            title="No favorite documents"
            description="Click the heart on a document to keep it here."
          />
        ) : (
          <div className="space-y-3">
            {docs.map((d) => (
              <DocumentCard
                key={d.id}
                document={d}
                right={<UnfavoriteButton onClick={() => favorites.setDocument(d.id, false)} />}
              />
            ))}
          </div>
        )
      ) : models.length === 0 ? (
        <EmptyState
          icon={<Heart className="size-5" />}
          title="No favorite boiler models"
          description="Click the heart on a boiler model to keep it here."
        />
      ) : (
        <div className="space-y-3">
          {models.map((m) => (
            <div key={m.id} className="flex items-center gap-4 rounded-lg border border-border bg-card p-3">
              <Link to={`/models/${m.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                <BoilerModelPhoto imageUrl={m.image_url} className="h-[90px] w-[70px]" />
                <div className="min-w-0">
                  <p className="font-semibold">{m.name}</p>
                  {m.description && <p className="line-clamp-2 text-sm text-muted-foreground">{m.description}</p>}
                  <p className="text-xs text-muted-foreground">
                    {[outputRangeLabel(m), m.fuel_type, `${m.document_count} documents`].filter(Boolean).join(" • ")}
                  </p>
                </div>
              </Link>
              <UnfavoriteButton onClick={() => favorites.setModel(m.id, false)} />
            </div>
          ))}
        </div>
      )}
    </TechPage>
  );
}

function UnfavoriteButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full p-2 hover:bg-destructive/10"
      aria-label="Remove from favorites"
      title="Remove from favorites"
    >
      <Heart className="size-5 fill-red-500 text-red-500" />
    </button>
  );
}

export function TechRecentPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["recently-viewed", 50],
    queryFn: () => api.recentlyViewed(50),
  });
  return (
    <TechPage title="Recently Viewed">
      {isLoading ? (
        <LoadingBlock />
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<FileText className="size-5" />}
          title="No recently viewed documents"
          description="Manuals you open will appear here."
        />
      ) : (
        <div className="space-y-3">
          {data!.map(({ document, viewed_at }) => (
            <DocumentCard key={document.id} document={document} subtitle={`Viewed ${formatRelative(viewed_at)}`} />
          ))}
        </div>
      )}
    </TechPage>
  );
}

// ---------------------------------------------------------------------------
// Quick search
// ---------------------------------------------------------------------------

export function TechSearchPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [input, setInput] = useState(params.get("q") ?? "");
  const q = useDebounced(input.trim(), 250);

  const results = useQuery({
    queryKey: ["quick-search", q],
    queryFn: () => api.quickSearch(q, 6),
    enabled: q.length > 0,
    placeholderData: (previous) => previous,
  });
  const data = q ? results.data : undefined;
  const empty =
    data && data.boiler_models.length === 0 && data.documents.length === 0 && data.issues.length === 0;

  return (
    <TechPage title="Quick Search">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) navigate(`/documents?q=${encodeURIComponent(input.trim())}`);
        }}
        className="relative"
      >
        <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Model name, error code, manual title..."
          className="h-11 pl-9"
        />
        {results.isFetching && <Spinner className="absolute top-1/2 right-3 size-4 -translate-y-1/2" />}
      </form>

      {!q ? (
        <div className="flex gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
          <Lightbulb className="size-5 shrink-0 text-primary" />
          <p>
            Search boiler models, manuals and your cases. For how to fix a fault, ask the{" "}
            <Link to="/assistant" className="font-medium text-primary hover:underline">
              AI assistant
            </Link>
            .
          </p>
        </div>
      ) : empty ? (
        <EmptyState
          title={`Nothing found for "${q}"`}
          description="Check the spelling, or try a model or serial number."
        />
      ) : data ? (
        <div className="space-y-6">
          {data.boiler_models.length > 0 && (
            <div className="space-y-2">
              <SectionTitle title="Boiler Models" />
              {data.boiler_models.map((m) => (
                <Link
                  key={m.id}
                  to={`/models/${m.id}`}
                  className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:border-primary/50"
                >
                  <BoilerModelPhoto imageUrl={m.image_url} className="h-[60px] w-12" />
                  <span className="min-w-0">
                    <span className="block font-medium">{m.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[m.model_number, m.fuel_type, outputRangeLabel(m)].filter(Boolean).join(" • ")}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
          {data.documents.length > 0 && (
            <div className="space-y-2">
              <SectionTitle title="Documents" />
              {data.documents.map((d) => (
                <DocumentCard key={d.id} document={d} />
              ))}
              <Link to={`/documents?q=${encodeURIComponent(q)}`} className="inline-block text-sm font-medium text-primary hover:underline">
                See all documents matching "{q}"
              </Link>
            </div>
          )}
          {data.issues.length > 0 && (
            <div className="space-y-2">
              <SectionTitle title="Cases" />
              <Card className="p-1">
                {data.issues.map((i) => (
                  <IssueRow key={i.id} issue={i} />
                ))}
              </Card>
            </div>
          )}
        </div>
      ) : null}
    </TechPage>
  );
}

