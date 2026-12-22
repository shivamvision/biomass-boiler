import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Download,
  FolderInput,
  FolderPlus,
  Inbox,
  Layers,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Search as SearchIcon,
  Trash2,
  UploadCloud,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { CategoryBadge, DocumentThumb } from "@/components/ApiImage";
import { BoilerModelPicker } from "@/components/BoilerModelPicker";
import {
  DOCUMENTS_DRAG_TYPE,
  FolderBreadcrumb,
  FolderDialog,
  FolderPickerDialog,
  FolderSelect,
  FolderTile,
  folderMeta,
  type DropPayload,
  type FolderFormValues,
} from "@/components/Folders";
import { PageHeader } from "@/components/layout/AppShell";
import { StatusBadge, isInFlight } from "@/components/StatusBadge";
import { UploadDialog } from "@/components/UploadDialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import {
  Badge,
  Card,
  EmptyState,
  LoadingBlock,
  Pagination,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { useDebounced } from "@/hooks/useDebounced";
import { ApiError, api } from "@/lib/api";
import { useCategoryMeta, useDocumentCategories } from "@/hooks/useCategories";
import { ROOT_LABEL, buildFolderTree, type FolderTree } from "@/lib/folders";
import { boilerModelLabel, isImageDocument } from "@/lib/labels";
import { cn, formatBytes, formatRelative } from "@/lib/utils";
import type {
  BoilerModelBrief,
  Collection,
  DocumentCategory,
  DocumentRecord,
  IndexingState,
} from "@/types";

const PAGE_SIZE = 15;

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Any status" },
  { value: "ready", label: "Ready" },
  { value: "processing", label: "Indexing" },
  { value: "pending", label: "Queued" },
  { value: "failed", label: "Failed" },
];

/** Sort choices, each mapping to the API's sort column and direction. */
const SORT_OPTIONS: { value: string; label: string; sort: string; order: "asc" | "desc" }[] = [
  { value: "", label: "Newest first", sort: "created_at", order: "desc" },
  { value: "oldest", label: "Oldest first", sort: "created_at", order: "asc" },
  { value: "updated", label: "Recently updated", sort: "updated_at", order: "desc" },
  { value: "title", label: "Title A–Z", sort: "title", order: "asc" },
  { value: "largest", label: "Largest first", sort: "size_bytes", order: "desc" },
  { value: "popular", label: "Most opened", sort: "popular", order: "desc" },
];

/** What a "Move to…" dialog is moving: some documents, or one folder. */
type MoveTarget = { kind: "documents"; ids: string[] } | { kind: "folder"; folder: Collection };

export function DocumentCenterPage() {
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const categoryMeta = useCategoryMeta();
  const [params, setParams] = useSearchParams();

  // The folder being viewed; "" is the top level.
  const folderId = params.get("folder") ?? "";
  const page = Number(params.get("page") ?? 1);
  const status = params.get("status") ?? "";
  const tag = params.get("tag") ?? "";
  const category = params.get("category") ?? "";
  const boilerModelId = params.get("boiler_model") ?? "";
  const extension = params.get("type") ?? "";
  const onlyMine = params.get("mine") === "1";
  const sortKey = params.get("sort") ?? "";
  const sorting = SORT_OPTIONS.find((o) => o.value === sortKey) ?? SORT_OPTIONS[0];
  // Search scope while inside a folder: everywhere (default) or just this
  // folder and its subfolders. A document filed at the top level must still
  // turn up when searching from deep inside the tree.
  const scopedToFolder = params.get("scope") === "folder";
  const [searchInput, setSearchInput] = useState(params.get("q") ?? "");
  const search = useDebounced(searchInput, 300);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [renaming, setRenaming] = useState<Collection | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<Collection | null>(null);
  const [moving, setMoving] = useState<MoveTarget | null>(null);
  const [editing, setEditing] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState<DocumentRecord | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [reindexingFailed, setReindexingFailed] = useState(false);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  const openFolder = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("folder", id);
    else next.delete("folder");
    next.delete("page");
    setParams(next);
    setSelected(new Set());
  };

  // Keep the URL in step with the debounced search box.
  useEffect(() => {
    const current = params.get("q") ?? "";
    if (current !== search) setParam("q", search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Selection never survives a change of folder or page.
  useEffect(() => setSelected(new Set()), [folderId, page]);

  const collectionsQuery = useQuery({
    queryKey: ["collections"],
    queryFn: api.listCollections,
  });
  const collections = collectionsQuery.data ?? [];
  const tree = useMemo(() => buildFolderTree(collections), [collections]);
  const currentFolder = folderId ? tree.byId.get(folderId) : undefined;
  const folderMissing = Boolean(folderId) && collectionsQuery.isSuccess && !currentFolder;
  const path = useMemo(() => tree.pathTo(folderId || null), [tree, folderId]);
  const subfolders = tree.childrenOf(folderId || null);

  const { data: tags = [] } = useQuery({ queryKey: ["tags"], queryFn: api.listTags });

  const { data: categories = [] } = useQuery({
    queryKey: ["document-categories", "all"],
    queryFn: () => api.documentCategories({ ready_only: false }),
  });

  const { data: boilerModels } = useQuery({
    queryKey: ["boiler-models", "filter-options"],
    queryFn: () => api.listBoilerModels({ page_size: 200, sort: "name" }),
  });

  const { data: supportedTypes } = useQuery({
    queryKey: ["supported-types"],
    queryFn: api.supportedTypes,
    staleTime: Infinity,
  });
  const fileTypes = useMemo(() => Object.keys(supportedTypes ?? {}).sort(), [supportedTypes]);

  // With a search or filter active the view flattens, like a file explorer's
  // search: every folder by default, or this folder and everything beneath it
  // when scoped. Otherwise just the documents at this level.
  const filtering = Boolean(
    search || status || tag || category || boilerModelId || extension || onlyMine,
  );
  const searchHere = filtering && scopedToFolder && Boolean(folderId);

  const documentsQuery = useQuery({
    queryKey: [
      "documents",
      {
        page,
        search,
        status,
        folderId,
        filtering,
        searchHere,
        tag,
        category,
        boilerModelId,
        extension,
        onlyMine,
        sort: sorting.value,
      },
    ],
    queryFn: () =>
      api.listDocuments({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        status: status || undefined,
        collection_id: filtering && !searchHere ? undefined : folderId || undefined,
        include_subfolders: searchHere,
        unfiled: !filtering && !folderId,
        tag: tag ? [tag] : undefined,
        category: category || undefined,
        boiler_model_id: boilerModelId || undefined,
        extension: extension || undefined,
        uploader_id: onlyMine ? user?.id : undefined,
        sort: sorting.sort,
        order: sorting.order,
      }),
    enabled: !folderMissing,
    // Poll while anything is still being indexed so statuses settle on their own.
    refetchInterval: (query) =>
      query.state.data?.items.some((d) => isInFlight(d.status)) ? 3000 : false,
  });

  const documents = documentsQuery.data?.items ?? [];
  const total = documentsQuery.data?.total ?? 0;

  // Indexing health for the whole library, or for this folder and everything
  // beneath it, so failures surface even when the page in view has none.
  const countsQuery = useQuery({
    queryKey: ["documents", "status-counts", folderId],
    queryFn: () =>
      api.documentStatusCounts({
        collection_id: folderId || undefined,
        include_subfolders: true,
      }),
    enabled: !folderMissing,
    refetchInterval: (query) => {
      const data = query.state.data;
      return data && (data.pending + data.processing > 0 || data.paused) ? 3000 : false;
    },
  });
  const counts = countsQuery.data;

  const pauseIndexing = useMutation({
    mutationFn: () => api.pauseIndexing(),
    onSuccess: () => {
      toast.success("Indexing stopped", "Queued documents keep their place until you resume.");
      invalidate();
    },
    onError: (e) => toast.error("Could not stop indexing", asMessage(e)),
  });

  const resumeIndexing = useMutation({
    mutationFn: () => api.resumeIndexing(),
    onSuccess: () => {
      toast.success("Indexing resumed");
      invalidate();
    },
    onError: (e) => toast.error("Could not resume indexing", asMessage(e)),
  });

  const allSelected = documents.length > 0 && documents.every((d) => selected.has(d.id));
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(documents.map((d) => d.id)));
  const toggleOne = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["documents"] });
    queryClient.invalidateQueries({ queryKey: ["collections"] });
    queryClient.invalidateQueries({ queryKey: ["stats"] });
    queryClient.invalidateQueries({ queryKey: ["document-categories"] });
    queryClient.invalidateQueries({ queryKey: ["boiler-models"] });
  };

  /* ------------------------------------------------------------ mutations */

  const reprocess = useMutation({
    mutationFn: (id: string) => api.reprocessDocument(id),
    onSuccess: () => {
      toast.success("Re-indexing queued");
      invalidate();
    },
    onError: (e) => toast.error("Could not reprocess", asMessage(e)),
  });

  const bulkReprocess = useMutation({
    mutationFn: (ids: string[]) => api.bulkReprocessDocuments(ids),
    onSuccess: (response) => {
      toast.success(response.detail);
      setSelected(new Set());
      invalidate();
    },
    onError: (e) => toast.error("Could not re-index", asMessage(e)),
  });

  const reindexFailed = useMutation({
    mutationFn: () => api.reindexFailedDocuments({ collection_id: folderId || undefined }),
    onSuccess: (response) => {
      toast.success(response.detail, "Statuses update here as the worker gets through them.");
      setReindexingFailed(false);
      invalidate();
    },
    onError: (e) => toast.error("Could not re-index", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteDocument(id),
    onSuccess: () => {
      toast.success("Document deleted");
      setDeleting(null);
      setSelected(new Set());
      invalidate();
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  const bulkRemove = useMutation({
    mutationFn: () => api.bulkDeleteDocuments([...selected]),
    onSuccess: (response) => {
      toast.success(response.detail);
      setBulkDeleting(false);
      setSelected(new Set());
      invalidate();
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  const moveDocuments = useMutation({
    mutationFn: ({ ids, to }: { ids: string[]; to: string | null }) =>
      api.moveDocuments(ids, to),
    onSuccess: (response, { to }) => {
      toast.success(
        response.detail,
        to ? `Now in ${tree.byId.get(to)?.name ?? "folder"}` : `Now at ${ROOT_LABEL}`,
      );
      setMoving(null);
      setSelected(new Set());
      invalidate();
    },
    onError: (e) => toast.error("Could not move", asMessage(e)),
  });

  const createFolder = useMutation({
    mutationFn: (values: FolderFormValues) =>
      api.createCollection({
        name: values.name,
        color: values.color,
        description: values.description || null,
        parent_id: folderId || null,
      }),
    onSuccess: (folder) => {
      toast.success("Folder created", folder.name);
      setNewFolderOpen(false);
      queryClient.invalidateQueries({ queryKey: ["collections"] });
    },
    onError: (e) => toast.error("Could not create folder", asMessage(e)),
  });

  const updateFolder = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: {
        name?: string;
        color?: string;
        description?: string | null;
        parent_id?: string | null;
      };
    }) => api.updateCollection(id, payload),
    onSuccess: (folder, { payload }) => {
      toast.success("parent_id" in payload ? "Folder moved" : "Folder updated", folder.name);
      setRenaming(null);
      setMoving(null);
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (e) => toast.error("Could not update folder", asMessage(e)),
  });

  const deleteFolder = useMutation({
    mutationFn: (id: string) => api.deleteCollection(id),
    onSuccess: (response, id) => {
      toast.success("Folder deleted", response.detail);
      setDeletingFolder(null);
      // If the open folder (or one above it) was deleted, step up to its parent.
      if (path.some((f) => f.id === id)) {
        openFolder(tree.byId.get(id)?.parent_id ?? null);
      }
      invalidate();
    },
    onError: (e) => toast.error("Could not delete folder", asMessage(e)),
  });

  /** A drop on a folder tile or breadcrumb item: documents or a folder landing in `to`. */
  const handleDrop = (to: string | null, payload: DropPayload) => {
    if (payload.documentIds?.length) {
      moveDocuments.mutate({ ids: payload.documentIds, to });
    } else if (payload.folderId && isAdmin) {
      const folder = tree.byId.get(payload.folderId);
      if (!folder || folder.parent_id === to) return;
      if (to && tree.subtreeIds(folder.id).has(to)) {
        toast.error("A folder cannot be moved into itself");
        return;
      }
      updateFolder.mutate({ id: folder.id, payload: { parent_id: to } });
    }
  };

  const download = async (doc: DocumentRecord) => {
    try {
      await api.downloadDocument(doc.id, doc.original_filename);
    } catch (e) {
      toast.error("Download failed", asMessage(e));
    }
  };

  const canModify = (doc: DocumentRecord) => isAdmin || doc.uploader?.id === user?.id;

  /** Selected documents this user may re-index; images carry no text to index. */
  const reindexable = documents.filter(
    (doc) => selected.has(doc.id) && canModify(doc) && !isImageDocument(doc),
  );

  const activeFilters = [
    status,
    tag,
    search,
    category,
    boilerModelId,
    extension,
    onlyMine ? "mine" : "",
  ].filter(Boolean).length;

  /** Folder path of a document: relative to this folder when scoped, else from the top. */
  const locationOf = (doc: DocumentRecord): Collection[] =>
    tree.pathTo(doc.collection?.id ?? null).slice(searchHere ? path.length : 0);

  /* --------------------------------------------------------------- render */

  if (folderMissing) {
    return (
      <div className="space-y-6 p-6">
        <FolderBreadcrumb path={[]} onNavigate={openFolder} />
        <Card>
          <EmptyState
            icon={<Inbox className="size-5" />}
            title="Folder not found"
            description="It may have been deleted or moved. Go back to the top level to find it."
            action={<Button onClick={() => openFolder(null)}>Back to {ROOT_LABEL}</Button>}
          />
        </Card>
      </div>
    );
  }

  const folderEmpty =
    !filtering &&
    subfolders.length === 0 &&
    documents.length === 0 &&
    !documentsQuery.isLoading;

  return (
    <div className="space-y-5 p-6">
      <div className="space-y-3">
        <FolderBreadcrumb path={path} onNavigate={openFolder} onDropOn={handleDrop} />
        <PageHeader
          title={currentFolder?.name ?? "Document Centre"}
          description={
            currentFolder
              ? currentFolder.description || folderMeta(currentFolder)
              : "Browse folders, upload documents and keep the knowledge base organised."
          }
          actions={
            <>
              {isAdmin && (
                <Button variant="outline" onClick={() => setNewFolderOpen(true)}>
                  <FolderPlus />
                  New folder
                </Button>
              )}
              <Button onClick={() => setUploadOpen(true)}>
                <UploadCloud />
                Upload
              </Button>
            </>
          }
        />
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={
              searchHere && currentFolder
                ? `Search in ${currentFolder.name} and its subfolders…`
                : "Search all documents…"
            }
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <Select
          className="w-36"
          value={status}
          onChange={(e) => setParam("status", e.target.value)}
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Select
          className="w-44"
          value={category}
          onChange={(e) => setParam("category", e.target.value)}
        >
          <option value="">Any category</option>
          {categories.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label} ({c.count})
            </option>
          ))}
        </Select>
        <Select
          className="w-44"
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
        <Select className="w-36" value={tag} onChange={(e) => setParam("tag", e.target.value)}>
          <option value="">Any tag</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
        <Select
          className="w-32"
          value={extension}
          onChange={(e) => setParam("type", e.target.value)}
          aria-label="File type"
        >
          <option value="">Any type</option>
          {fileTypes.map((ext) => (
            <option key={ext} value={ext}>
              .{ext}
            </option>
          ))}
        </Select>
        <Button
          variant={onlyMine ? "default" : "outline"}
          onClick={() => setParam("mine", onlyMine ? "" : "1")}
          aria-pressed={onlyMine}
          title="Only documents you uploaded"
        >
          <UserRound />
          My uploads
        </Button>
        <Select
          className="w-40"
          value={sorting.value}
          onChange={(e) => setParam("sort", e.target.value)}
          aria-label="Sort order"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value || "newest"} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        {activeFilters > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearchInput("");
              const next = new URLSearchParams();
              if (folderId) next.set("folder", folderId);
              if (scopedToFolder) next.set("scope", "folder");
              if (sorting.value) next.set("sort", sorting.value);
              setParams(next, { replace: true });
            }}
          >
            <X />
            Clear
          </Button>
        )}
      </div>

      {/* Indexing health: failures anywhere in scope, and what is still in flight. */}
      {counts && (counts.failed > 0 || counts.pending + counts.processing > 0 || counts.paused) && (
        <IndexingSummary
          counts={counts}
          scopeLabel={currentFolder ? `in ${currentFolder.name} and its subfolders` : ""}
          showingFailed={status === "failed"}
          onShowFailed={() => setParam("status", "failed")}
          onReindexFailed={isAdmin ? () => setReindexingFailed(true) : undefined}
          onStop={isAdmin ? () => pauseIndexing.mutate() : undefined}
          onResume={isAdmin ? () => resumeIndexing.mutate() : undefined}
          busy={pauseIndexing.isPending || resumeIndexing.isPending}
        />
      )}

      {/* Folders at this level (hidden while searching: results are flat). */}
      {!filtering && subfolders.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Folders{" "}
            <span className="normal-case tracking-normal">({subfolders.length})</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {subfolders.map((folder) => (
              <FolderTile
                key={folder.id}
                folder={folder}
                onOpen={() => openFolder(folder.id)}
                draggable={isAdmin}
                onDropInto={(payload) => handleDrop(folder.id, payload)}
                onRename={isAdmin ? () => setRenaming(folder) : undefined}
                onMove={isAdmin ? () => setMoving({ kind: "folder", folder }) : undefined}
                onDelete={isAdmin ? () => setDeletingFolder(folder) : undefined}
              />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        {!folderEmpty && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {filtering ? "Results" : "Documents"}{" "}
              <span className="normal-case tracking-normal">({total})</span>
              {filtering && currentFolder && (
                <span className="ml-2 normal-case tracking-normal">
                  {searchHere ? `in ${currentFolder.name} and its subfolders` : "in all folders"}
                </span>
              )}
            </h2>
            {filtering && currentFolder && (
              <div
                className="flex items-center gap-0.5 rounded-md border border-border bg-card p-0.5 text-xs"
                role="group"
                aria-label="Search scope"
              >
                <ScopeButton active={!scopedToFolder} onClick={() => setParam("scope", "")}>
                  All folders
                </ScopeButton>
                <ScopeButton active={scopedToFolder} onClick={() => setParam("scope", "folder")}>
                  This folder
                </ScopeButton>
              </div>
            )}
          </div>
        )}
        <Card>
          {/* Bulk bar */}
          {selected.size > 0 && (
            <div className="flex items-center justify-between gap-3 border-b border-border bg-primary/5 px-4 py-2.5 text-sm">
              <span className="font-medium">{selected.size} selected</span>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                  Clear selection
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMoving({ kind: "documents", ids: [...selected] })}
                >
                  <FolderInput />
                  Move to…
                </Button>
                {reindexable.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => bulkReprocess.mutate(reindexable.map((d) => d.id))}
                    loading={bulkReprocess.isPending}
                    title={
                      reindexable.length < selected.size
                        ? `${reindexable.length} of ${selected.size} can be re-indexed (images and others' uploads are skipped)`
                        : undefined
                    }
                  >
                    <RefreshCw />
                    Re-index{reindexable.length < selected.size ? ` (${reindexable.length})` : ""}
                  </Button>
                )}
                {isAdmin && (
                  <Button variant="destructive" size="sm" onClick={() => setBulkDeleting(true)}>
                    <Trash2 />
                    Delete
                  </Button>
                )}
              </div>
            </div>
          )}

          {documentsQuery.isLoading || (collectionsQuery.isLoading && !collections.length) ? (
            <LoadingBlock label="Loading…" />
          ) : documentsQuery.isError ? (
            <EmptyState
              icon={<X className="size-5" />}
              title="Could not load documents"
              description={asMessage(documentsQuery.error)}
              action={
                <Button variant="outline" onClick={() => documentsQuery.refetch()}>
                  Try again
                </Button>
              }
            />
          ) : documents.length === 0 ? (
            <EmptyState
              icon={<Inbox className="size-5" />}
              title={
                filtering
                  ? "No documents match"
                  : subfolders.length > 0
                    ? "No documents at this level"
                    : currentFolder
                      ? "This folder is empty"
                      : "No documents yet"
              }
              description={
                filtering
                  ? searchHere
                    ? "Nothing in this folder matches. Switch to \"All folders\" to search everywhere."
                    : "Try clearing a filter or widening your search."
                  : subfolders.length > 0
                    ? "Open a folder above, or upload documents here."
                    : "Upload documents here, or create a subfolder to organise them."
              }
              action={
                filtering ? undefined : (
                  <div className="flex gap-2">
                    <Button onClick={() => setUploadOpen(true)}>
                      <UploadCloud />
                      Upload documents
                    </Button>
                    {isAdmin && (
                      <Button variant="outline" onClick={() => setNewFolderOpen(true)}>
                        <FolderPlus />
                        New folder
                      </Button>
                    )}
                  </div>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--primary)]"
                        checked={allSelected}
                        onChange={toggleAll}
                        aria-label="Select all on this page"
                      />
                    </th>
                    <th className="px-2 py-2.5 font-medium">Document</th>
                    <th className="px-2 py-2.5 font-medium">Status</th>
                    <th className="hidden px-2 py-2.5 font-medium md:table-cell">Category</th>
                    {filtering && (
                      <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Location</th>
                    )}
                    <th className="hidden px-2 py-2.5 font-medium xl:table-cell">Chunks</th>
                    <th className="hidden px-2 py-2.5 font-medium md:table-cell">Size</th>
                    <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Uploaded</th>
                    <th className="w-10 px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => (
                    <tr
                      key={doc.id}
                      draggable
                      onDragStart={(event) => {
                        // Dragging a selected row drags the whole selection.
                        const ids = selected.has(doc.id) ? [...selected] : [doc.id];
                        event.dataTransfer.setData(DOCUMENTS_DRAG_TYPE, JSON.stringify(ids));
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      className={cn(
                        "border-b border-border last:border-0 hover:bg-accent/40",
                        selected.has(doc.id) && "bg-primary/5",
                      )}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--primary)]"
                          checked={selected.has(doc.id)}
                          onChange={() => toggleOne(doc.id)}
                          aria-label={`Select ${doc.title}`}
                        />
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex items-start gap-2.5">
                          <DocumentThumb doc={doc} />
                          <div className="min-w-0">
                            <Link
                              to={`/documents/${doc.id}`}
                              className="block truncate font-medium hover:text-primary hover:underline"
                            >
                              {doc.title}
                            </Link>
                            <p className="truncate text-xs text-muted-foreground">
                              {doc.original_filename}
                            </p>
                            {doc.boiler_models.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {doc.boiler_models.slice(0, 2).map((model) => (
                                  <Badge key={model.id} variant="primary">
                                    {boilerModelLabel(model)}
                                  </Badge>
                                ))}
                                {doc.boiler_models.length > 2 && (
                                  <Badge variant="primary">
                                    +{doc.boiler_models.length - 2}
                                  </Badge>
                                )}
                              </div>
                            )}
                            {doc.tags.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {doc.tags.slice(0, 3).map((t) => (
                                  <Badge key={t} variant="outline">
                                    {t}
                                  </Badge>
                                ))}
                                {doc.tags.length > 3 && (
                                  <Badge variant="outline">+{doc.tags.length - 3}</Badge>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <StatusBadge status={doc.status} />
                        {doc.error_message && (doc.status === "failed" || doc.status === "pending") && (
                          <p
                            className={cn(
                              "mt-1 max-w-56 truncate text-xs",
                              doc.status === "failed" ? "text-destructive" : "text-muted-foreground",
                            )}
                            title={doc.error_message}
                          >
                            {doc.error_message}
                          </p>
                        )}
                      </td>
                      <td className="hidden px-2 py-3 md:table-cell">
                        <button
                          onClick={() =>
                            setParam("category", category === doc.category ? "" : doc.category)
                          }
                          className="hover:opacity-80"
                          title={`Filter by ${categoryMeta(doc.category).label}`}
                        >
                          <CategoryBadge category={doc.category} />
                        </button>
                      </td>
                      {filtering && (
                        <td className="hidden px-2 py-3 lg:table-cell">
                          <LocationCell
                            location={locationOf(doc)}
                            unfiled={!doc.collection}
                            onNavigate={openFolder}
                          />
                        </td>
                      )}
                      <td className="hidden px-2 py-3 text-muted-foreground xl:table-cell">
                        {doc.chunk_count || "—"}
                      </td>
                      <td className="hidden px-2 py-3 text-muted-foreground md:table-cell">
                        {formatBytes(doc.size_bytes)}
                      </td>
                      <td className="hidden px-2 py-3 lg:table-cell">
                        <p className="text-xs">{formatRelative(doc.created_at)}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {doc.uploader?.full_name ?? "Unknown"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <RowMenu
                          onDownload={() => download(doc)}
                          onMove={
                            canModify(doc)
                              ? () => setMoving({ kind: "documents", ids: [doc.id] })
                              : undefined
                          }
                          onReprocess={
                            canModify(doc) && !isImageDocument(doc)
                              ? () => reprocess.mutate(doc.id)
                              : undefined
                          }
                          onEdit={canModify(doc) ? () => setEditing(doc) : undefined}
                          onDelete={canModify(doc) ? () => setDeleting(doc) : undefined}
                        />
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
      </section>

      {/* ------------------------------------------------------------ dialogs */}

      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        tree={tree}
        defaultCollectionId={folderId || undefined}
        defaultCategory={(category as DocumentCategory) || undefined}
        defaultBoilerModels={boilerModels?.items.filter((m) => m.id === boilerModelId)}
      />

      {editing && (
        <EditDocumentDialog document={editing} tree={tree} onClose={() => setEditing(null)} />
      )}

      <FolderDialog
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="New folder"
        description={currentFolder ? `Inside ${currentFolder.name}` : "At the top level"}
        submitLabel="Create folder"
        loading={createFolder.isPending}
        onSubmit={(values) => createFolder.mutate(values)}
      />

      <FolderDialog
        open={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title="Rename folder"
        submitLabel="Save"
        initial={
          renaming
            ? {
                name: renaming.name,
                color: renaming.color,
                description: renaming.description ?? "",
              }
            : undefined
        }
        loading={updateFolder.isPending}
        onSubmit={(values) =>
          renaming &&
          updateFolder.mutate({
            id: renaming.id,
            payload: {
              name: values.name,
              color: values.color,
              description: values.description || null,
            },
          })
        }
      />

      <FolderPickerDialog
        open={Boolean(moving)}
        onClose={() => setMoving(null)}
        tree={tree}
        title={
          moving?.kind === "folder"
            ? `Move "${moving.folder.name}" to…`
            : `Move ${moving?.kind === "documents" ? moving.ids.length : 0} document${
                moving?.kind === "documents" && moving.ids.length === 1 ? "" : "s"
              } to…`
        }
        description={
          moving?.kind === "folder"
            ? "A folder cannot be moved into itself or one of its own subfolders."
            : undefined
        }
        initialId={moving?.kind === "folder" ? moving.folder.parent_id : folderId || null}
        disabledIds={moving?.kind === "folder" ? tree.subtreeIds(moving.folder.id) : undefined}
        loading={moveDocuments.isPending || updateFolder.isPending}
        onPick={(to) => {
          if (!moving) return;
          if (moving.kind === "documents") moveDocuments.mutate({ ids: moving.ids, to });
          else updateFolder.mutate({ id: moving.folder.id, payload: { parent_id: to } });
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingFolder)}
        onClose={() => setDeletingFolder(null)}
        onConfirm={() => deletingFolder && deleteFolder.mutate(deletingFolder.id)}
        loading={deleteFolder.isPending}
        title="Delete this folder?"
        confirmLabel="Delete folder"
        message={
          <>
            <strong className="text-foreground">{deletingFolder?.name}</strong> will be removed.
            Nothing inside is lost: its {deletingFolder?.document_count ?? 0} document(s) and{" "}
            {deletingFolder?.child_count ?? 0} subfolder(s) move up to{" "}
            {deletingFolder?.parent_id
              ? (tree.byId.get(deletingFolder.parent_id)?.name ?? "the parent folder")
              : ROOT_LABEL}
            .
          </>
        }
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title="Delete this document?"
        message={
          <>
            <strong className="text-foreground">{deleting?.title}</strong> and its{" "}
            {deleting?.chunk_count ?? 0} indexed chunk(s) will be removed permanently, along
            with the stored file. This cannot be undone.
          </>
        }
      />

      <ConfirmDialog
        open={reindexingFailed}
        onClose={() => setReindexingFailed(false)}
        onConfirm={() => reindexFailed.mutate()}
        loading={reindexFailed.isPending}
        destructive={false}
        confirmLabel="Re-index failed"
        title={`Re-index ${counts?.failed ?? 0} failed document(s)?`}
        message={
          <>
            Every failed document{currentFolder ? ` in ${currentFolder.name} and its subfolders` : ""}{" "}
            is extracted and embedded again, and any left stalled while indexing is requeued too.
            Documents that fail for the same reason (a scanned PDF with no text, a corrupt file,
            an embedding provider that is down) will fail again until the cause is fixed.
          </>
        }
      />

      <ConfirmDialog
        open={bulkDeleting}
        onClose={() => setBulkDeleting(false)}
        onConfirm={() => bulkRemove.mutate()}
        loading={bulkRemove.isPending}
        title={`Delete ${selected.size} document(s)?`}
        message="The files and all of their indexed chunks will be removed permanently."
      />
    </div>
  );
}

/* ------------------------------------------------------------------ bits */

function asMessage(error: unknown): string | undefined {
  return error instanceof ApiError ? error.message : undefined;
}

function ScopeButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded px-2 py-1 font-medium transition-colors",
        active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

/** Folder path of a hit, each part a link. */
function LocationCell({
  location,
  unfiled,
  onNavigate,
}: {
  location: Collection[];
  unfiled: boolean;
  onNavigate: (folderId: string | null) => void;
}) {
  if (unfiled) return <span className="text-xs text-muted-foreground">{ROOT_LABEL}</span>;
  if (location.length === 0) return <span className="text-xs text-muted-foreground">Here</span>;
  return (
    <span className="flex flex-wrap items-center gap-0.5 text-xs">
      {location.map((folder, index) => (
        <span key={folder.id} className="flex items-center gap-0.5">
          {index > 0 && <span className="text-muted-foreground/60">/</span>}
          <button
            type="button"
            onClick={() => onNavigate(folder.id)}
            className="max-w-32 truncate rounded px-1 hover:bg-accent hover:text-primary"
            title={folder.name}
          >
            {folder.name}
          </button>
        </span>
      ))}
    </span>
  );
}

function IndexingSummary({
  counts,
  scopeLabel,
  showingFailed,
  onShowFailed,
  onReindexFailed,
  onStop,
  onResume,
  busy,
}: {
  counts: IndexingState;
  scopeLabel: string;
  showingFailed: boolean;
  onShowFailed: () => void;
  onReindexFailed?: () => void;
  onStop?: () => void;
  onResume?: () => void;
  busy?: boolean;
}) {
  const inFlight = counts.pending + counts.processing;
  const failed = counts.failed > 0;
  const waiting = counts.provider_wait_seconds > 0;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-4 py-2.5 text-sm",
        failed
          ? "border-destructive/30 bg-destructive/5 text-destructive"
          : "border-border bg-card text-muted-foreground",
      )}
      role="status"
    >
      {failed ? (
        <span className="flex items-center gap-2 font-medium">
          <AlertCircle className="size-4 shrink-0" />
          {counts.failed} document{counts.failed === 1 ? "" : "s"} failed to index
          {scopeLabel ? ` ${scopeLabel}` : ""}.
        </span>
      ) : null}
      {counts.paused ? (
        <span className="flex items-center gap-2">
          <Pause className="size-4 shrink-0" />
          Indexing stopped{counts.paused_by ? ` by ${counts.paused_by}` : ""}
          {inFlight > 0 ? `, ${inFlight} waiting in the queue` : ""}.
        </span>
      ) : inFlight > 0 ? (
        <span className="flex items-center gap-2">
          <Loader2 className={cn("size-4 shrink-0", !waiting && "animate-spin")} />
          {counts.processing > 0 && `${counts.processing} indexing`}
          {counts.processing > 0 && counts.pending > 0 && ", "}
          {counts.pending > 0 && `${counts.pending} queued`}
          {!failed && scopeLabel ? ` ${scopeLabel}` : ""}
          {waiting &&
            ` · AI provider rate-limited, retrying in ${Math.ceil(counts.provider_wait_seconds / 60)} min`}
        </span>
      ) : null}
      <div className="ml-auto flex gap-2">
        {failed && !showingFailed && (
          <Button variant="outline" size="sm" onClick={onShowFailed}>
            Show failed
          </Button>
        )}
        {failed && onReindexFailed && (
          <Button variant="outline" size="sm" onClick={onReindexFailed}>
            <RefreshCw />
            Re-index all failed
          </Button>
        )}
        {counts.paused && onResume && (
          <Button variant="outline" size="sm" onClick={onResume} loading={busy}>
            <Play />
            Resume indexing
          </Button>
        )}
        {!counts.paused && inFlight > 0 && onStop && (
          <Button variant="outline" size="sm" onClick={onStop} loading={busy}>
            <Pause />
            Stop indexing
          </Button>
        )}
      </div>
    </div>
  );
}

function RowMenu({
  onDownload,
  onMove,
  onReprocess,
  onEdit,
  onDelete,
}: {
  onDownload: () => void;
  onMove?: () => void;
  onReprocess?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    // Any click elsewhere dismisses the menu.
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="icon"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        aria-label="Row actions"
      >
        <MoreHorizontal />
      </Button>
      {open && (
        <div
          className="absolute right-0 top-9 z-20 w-44 overflow-hidden rounded-md border border-border bg-card py-1 shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <MenuItem icon={<Download className="size-4" />} onClick={onDownload}>
            Download
          </MenuItem>
          {onMove && (
            <MenuItem icon={<FolderInput className="size-4" />} onClick={onMove}>
              Move to folder…
            </MenuItem>
          )}
          {onReprocess && (
            <MenuItem icon={<RefreshCw className="size-4" />} onClick={onReprocess}>
              Re-index
            </MenuItem>
          )}
          {onEdit && (
            <MenuItem icon={<Layers className="size-4" />} onClick={onEdit}>
              Edit details
            </MenuItem>
          )}
          {onDelete && (
            <MenuItem
              icon={<Trash2 className="size-4" />}
              onClick={onDelete}
              className="text-destructive"
            >
              Delete
            </MenuItem>
          )}
        </div>
      )}
    </div>
  );
}

function MenuItem({
  icon,
  children,
  onClick,
  className,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent",
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function EditDocumentDialog({
  document,
  tree,
  onClose,
}: {
  document: DocumentRecord;
  tree: FolderTree;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: categories } = useDocumentCategories();
  const [title, setTitle] = useState(document.title);
  const [description, setDescription] = useState(document.description ?? "");
  const [tags, setTags] = useState(document.tags.join(", "));
  const [collectionId, setCollectionId] = useState(document.collection?.id ?? "");
  const [category, setCategory] = useState<DocumentCategory>(document.category);
  const [boilerModels, setBoilerModels] = useState<BoilerModelBrief[]>(document.boiler_models);

  const save = useMutation({
    mutationFn: () =>
      api.updateDocument(document.id, {
        title: title.trim(),
        description: description.trim() || null,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        collection_id: collectionId || null,
        category,
        boiler_model_ids: boilerModels.map((m) => m.id),
      }),
    onSuccess: () => {
      toast.success("Document updated");
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["document", document.id] });
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
      queryClient.invalidateQueries({ queryKey: ["document-categories"] });
      queryClient.invalidateQueries({ queryKey: ["boiler-models"] });
      onClose();
    },
    onError: (e) => toast.error("Could not save", asMessage(e)),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title="Edit document"
      description={document.original_filename}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Title" htmlFor="title">
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Description" htmlFor="desc">
          <Textarea
            id="desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Folder" htmlFor="coll">
            <FolderSelect id="coll" tree={tree} value={collectionId} onChange={setCollectionId} />
          </Field>
          <Field label="Tags" htmlFor="tags" hint="Comma separated">
            <Input id="tags" value={tags} onChange={(e) => setTags(e.target.value)} />
          </Field>
          <Field label="Category" htmlFor="category">
            <Select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value as DocumentCategory)}
            >
              {(categories ?? []).map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Boiler models">
          <BoilerModelPicker value={boilerModels} onChange={setBoilerModels} />
        </Field>
      </div>
    </Dialog>
  );
}

