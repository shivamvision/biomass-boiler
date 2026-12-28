import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Flame,
  Heart,
  LifeBuoy,
  Search as SearchIcon,
  Share2,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { BoilerModelPhoto } from "@/components/ApiImage";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, EmptyState, LoadingBlock } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useDebounced } from "@/hooks/useDebounced";
import { api } from "@/lib/api";
import { BOILER_FEATURE_LABELS, outputRangeLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";
import {
  Chip,
  DetailRow,
  DocumentCard,
  TechPage,
  errorText,
  openDocumentFile,
  useFavorites,
} from "@/tech/shared";

export function TechModelsPage() {
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput, 300);
  const [categoryId, setCategoryId] = useState("");
  const [fuel, setFuel] = useState("");
  const [sort, setSort] = useState<"name" | "created_at">("name");

  const { data: categories = [] } = useQuery({
    queryKey: ["boiler-categories"],
    queryFn: () => api.listBoilerCategories(),
  });
  const { data: fuels = [] } = useQuery({ queryKey: ["fuel-types"], queryFn: () => api.listFuelTypes() });

  const models = useInfiniteQuery({
    queryKey: ["boiler-models", "tech", { search, categoryId, fuel, sort }],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api.listBoilerModels({
        page: pageParam,
        page_size: 20,
        search: search || undefined,
        category_id: categoryId || undefined,
        fuel_type: fuel || undefined,
        sort,
        order: sort === "name" ? "asc" : "desc",
      }),
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });
  const items = models.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(search || categoryId || fuel);

  return (
    <TechPage
      wide
      title="Our"
      accent="Boiler Models"
      description="Explore the complete range of HERZ biomass boilers. Select a model to view documentation, manuals and support information."
    >
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-64 flex-1">
          <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by model name, code or keyword..."
            className="h-10 pl-9"
          />
        </div>
        <Select value={fuel} onChange={(e) => setFuel(e.target.value)} className="h-10 w-44">
          <option value="">All fuels</option>
          {fuels.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value as "name" | "created_at")} className="h-10 w-44">
          <option value="name">Name A–Z</option>
          <option value="created_at">Newest first</option>
        </Select>
      </div>
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Chip active={!categoryId} onClick={() => setCategoryId("")}>
            All Models
          </Chip>
          {categories.map((c) => (
            <Chip key={c.id} active={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? "" : c.id)}>
              {c.name}
            </Chip>
          ))}
        </div>
      )}

      {models.isLoading ? (
        <LoadingBlock />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Flame className="size-5" />}
          title="No boiler models found"
          description={filtered ? "Try a different search or fuel type." : "An administrator has not added any models yet."}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((m) => (
            <Link
              key={m.id}
              to={`/models/${m.id}`}
              className="flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/50"
            >
              <BoilerModelPhoto imageUrl={m.image_url} className="h-44 w-full rounded-none border-0 border-b" />
              <div className="flex items-center gap-2 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{m.name}</p>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{m.description || m.model_number}</p>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </div>
            </Link>
          ))}
        </div>
      )}
      {models.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" loading={models.isFetchingNextPage} onClick={() => models.fetchNextPage()}>
            Load more
          </Button>
        </div>
      )}
    </TechPage>
  );
}

type Tab = "docs" | "specs" | "support";

export function TechModelPage() {
  const { modelId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const favorites = useFavorites();
  const [tab, setTab] = useState<Tab>("docs");
  const [category, setCategory] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput, 300);

  const model = useQuery({ queryKey: ["boiler-model", modelId], queryFn: () => api.getBoilerModel(modelId) });

  const quickStart = useQuery({
    queryKey: ["boiler-model", modelId, "quick-start"],
    queryFn: async () => {
      for (const cat of ["installation", "user_manual"]) {
        const page = await api.listDocuments({
          boiler_model_id: modelId,
          category: cat,
          status: "ready",
          sort: "updated_at",
          order: "desc",
          page_size: 1,
        });
        if (page.items[0]) return page.items[0];
      }
      return null;
    },
  });

  const documents = useInfiniteQuery({
    queryKey: ["tech-documents", "model", modelId, { category, search }],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api.listDocuments({
        page: pageParam,
        page_size: 20,
        status: "ready",
        boiler_model_id: modelId,
        include_general: true,
        category: category || undefined,
        search: search || undefined,
        sort: "updated_at",
        order: "desc",
      }),
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
    enabled: tab === "docs",
  });

  const askAi = useMutation({
    mutationFn: () => api.createConversation({ boiler_model_id: modelId }),
    onSuccess: (conversation) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      navigate(`/assistant/${conversation.id}`);
    },
    onError: (e) => toast.error("Could not start a conversation", errorText(e)),
  });

  if (!model.data) {
    return model.isError ? (
      <div className="p-6">
        <EmptyState title="Boiler model not found" description={errorText(model.error)} />
      </div>
    ) : (
      <LoadingBlock />
    );
  }

  const m = model.data;
  const range = outputRangeLabel(m);
  const favorite = favorites.isModel(m.id);
  const docs = documents.data?.pages.flatMap((p) => p.items) ?? [];

  const share = async () => {
    const text = [`${m.name} — HERZ Energia`, m.model_number, m.description].filter(Boolean).join("\n");
    try {
      if (navigator.share) await navigator.share({ title: m.name, text, url: window.location.href });
      else {
        await navigator.clipboard.writeText(`${text}\n${window.location.href}`);
        toast.success("Copied to the clipboard");
      }
    } catch {
      /* dismissed */
    }
  };

  const openQuickStart = async () => {
    if (!quickStart.data) {
      toast.error("No installation guide or user manual is linked to this model yet.");
      return;
    }
    try {
      await openDocumentFile(quickStart.data.id);
    } catch (e) {
      toast.error("Could not open the file", errorText(e));
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div className="flex flex-col gap-6 md:flex-row">
        <BoilerModelPhoto imageUrl={m.image_url} className="h-64 w-full md:w-56" />
        <div className="min-w-0 flex-1 space-y-3">
          <p className="text-sm text-muted-foreground">
            <Link to="/models" className="hover:underline">
              Boiler Models
            </Link>{" "}
            › <span className="text-primary">{m.category?.name || m.series || m.name}</span>
          </p>
          <div className="flex items-start gap-2">
            <h1 className="flex-1 text-3xl font-semibold tracking-tight">{m.name}</h1>
            <button
              type="button"
              onClick={() => favorites.setModel(m.id, !favorite)}
              className="rounded-full p-2 hover:bg-accent"
              aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
              title={favorite ? "Remove from favorites" : "Add to favorites"}
            >
              <Heart className={favorite ? "size-5 fill-red-500 text-red-500" : "size-5 text-muted-foreground"} />
            </button>
            <button type="button" onClick={share} className="rounded-full p-2 hover:bg-accent" aria-label="Share" title="Share">
              <Share2 className="size-5 text-muted-foreground" />
            </button>
          </div>
          <p className="line-clamp-4 text-sm text-muted-foreground">{m.description || m.model_number}</p>
          <div className="flex flex-wrap gap-2">
            {m.features.slice(0, 3).map((f) => (
              <span key={f} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                {BOILER_FEATURE_LABELS[f]}
              </span>
            ))}
            {range && (
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">Output range {range}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="secondary" onClick={() => setTab("specs")}>
              View Specifications
            </Button>
            <Button onClick={openQuickStart} disabled={quickStart.isSuccess && !quickStart.data}>
              <BookOpen />
              Quick Start Guide
            </Button>
          </div>
        </div>
      </div>

      <div className="flex gap-1 border-b border-border">
        {(
          [
            ["docs", "Documentation"],
            ["specs", "Specifications"],
            ["support", "Support"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium",
              tab === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "docs" && (
        <div className="space-y-4">
          <div className="relative">
            <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search documents..."
              className="h-10 pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Chip active={!category} onClick={() => setCategory("")}>
              All Documents
            </Chip>
            {m.categories
              .filter((c) => c.count > 0)
              .map((c) => (
                <Chip key={c.value} active={category === c.value} onClick={() => setCategory(category === c.value ? "" : c.value)}>
                  {c.label}
                </Chip>
              ))}
          </div>
          {documents.isLoading ? (
            <LoadingBlock />
          ) : docs.length === 0 ? (
            <EmptyState
              title="No documents for this model"
              description="Try another category, or check the general documentation library."
            />
          ) : (
            <div className="space-y-3">
              {docs.map((d) => (
                <DocumentCard key={d.id} document={d} showUpdated subtitle={d.description ?? undefined} />
              ))}
            </div>
          )}
          {documents.hasNextPage && (
            <Button variant="ghost" loading={documents.isFetchingNextPage} onClick={() => documents.fetchNextPage()}>
              View All
            </Button>
          )}
        </div>
      )}

      {tab === "specs" &&
        (m.specifications.length === 0 && m.features.length === 0 && !m.model_number ? (
          <EmptyState title="No specifications yet" description="Technical data for this model has not been added." />
        ) : (
          <div className="space-y-4">
            <Card className="divide-y divide-border px-5 py-2">
              <DetailRow label="Model number" value={m.model_number} />
              <DetailRow label="Manufacturer" value={m.manufacturer} />
              <DetailRow label="Category" value={m.category?.name} />
              <DetailRow label="Series" value={m.series} />
              <DetailRow label="Fuel type" value={m.fuel_type} />
              <DetailRow label="Output Range" value={range} />
              {m.specifications.map((row, idx) => (
                <DetailRow key={idx} label={row.label} value={row.value} />
              ))}
            </Card>
            {m.features.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {m.features.map((f) => (
                  <div key={f} className="flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm">
                    <CheckCircle2 className="size-4 text-primary" />
                    {BOILER_FEATURE_LABELS[f]}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

      {tab === "support" && (
        <div className="space-y-4">
          <Card className="flex items-center gap-3 border-primary/30 bg-primary/5 p-4 text-sm font-medium">
            {m.open_issue_count > 0 ? (
              <>
                <AlertTriangle className="size-5 text-amber-500" />
                {m.open_issue_count} open cases for this model
              </>
            ) : (
              <>
                <CheckCircle2 className="size-5 text-primary" />
                No open cases for this model
              </>
            )}
          </Card>
          <p className="text-sm text-muted-foreground">
            Need help with this boiler? Diagnose the fault, report it to HERZ or ask the AI assistant.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => navigate(`/diagnose?modelId=${m.id}`)}>
              <Activity />
              Start diagnose for this model
            </Button>
            <Button variant="secondary" onClick={() => navigate(`/issues/new?modelId=${m.id}`)}>
              Report an issue
            </Button>
            <Button variant="outline" loading={askAi.isPending} onClick={() => askAi.mutate()}>
              <Sparkles />
              Ask the AI about this model
            </Button>
            <Button variant="ghost" onClick={() => navigate("/support")}>
              <LifeBuoy />
              Help & Support
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
