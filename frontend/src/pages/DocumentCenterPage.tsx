import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  FolderPlus,
  Inbox,
  Layers,
  MoreHorizontal,
  RefreshCw,
  Search as SearchIcon,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { CategoryBadge, DocumentThumb } from "@/components/ApiImage";
import { BoilerModelPicker } from "@/components/BoilerModelPicker";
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
import { boilerModelLabel, isImageDocument } from "@/lib/labels";
import { cn, collectionColor, formatBytes, formatRelative } from "@/lib/utils";
import type {
  BoilerModelBrief,
  Collection,
  DocumentCategory,
  DocumentRecord,
  DocumentStatus,
} from "@/types";

const PAGE_SIZE = 15;

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Any status" },
  { value: "ready", label: "Ready" },
  { value: "processing", label: "Indexing" },
  { value: "pending", label: "Queued" },
  { value: "failed", label: "Failed" },
];

export function DocumentCenterPage() {
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const categoryMeta = useCategoryMeta();
  const [params, setParams] = useSearchParams();

  const page = Number(params.get("page") ?? 1);
  const status = params.get("status") ?? "";
  const collectionId = params.get("collection") ?? "";
  const tag = params.get("tag") ?? "";
  const category = params.get("category") ?? "";
  const boilerModelId = params.get("boiler_model") ?? "";
  const [searchInput, setSearchInput] = useState(params.get("q") ?? "");
  const search = useDebounced(searchInput, 300);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState<DocumentRecord | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  // Keep the URL in step with the debounced search box.
  useEffect(() => {
    const current = params.get("q") ?? "";
    if (current !== search) setParam("q", search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data: collections = [] } = useQuery({
    queryKey: ["collections"],
    queryFn: api.listCollections,
  });

  const { data: tags = [] } = useQuery({ queryKey: ["tags"], queryFn: api.listTags });

  const { data: categories = [] } = useQuery({
    queryKey: ["document-categories", "all"],
    queryFn: () => api.documentCategories({ ready_only: false }),
  });

  const { data: boilerModels } = useQuery({
    queryKey: ["boiler-models", "filter-options"],
    queryFn: () => api.listBoilerModels({ page_size: 200, sort: "name" }),
  });

  const documentsQuery = useQuery({
    queryKey: [
      "documents",
      { page, search, status, collectionId, tag, category, boilerModelId },
    ],
    queryFn: () =>
      api.listDocuments({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        status: status || undefined,
        collection_id: collectionId || undefined,
        tag: tag ? [tag] : undefined,
        category: category || undefined,
        boiler_model_id: boilerModelId || undefined,
      }),
    // Poll while anything is still being indexed so statuses settle on their own.
    refetchInterval: (query) =>
      query.state.data?.items.some((d) => isInFlight(d.status)) ? 3000 : false,
  });

  const documents = documentsQuery.data?.items ?? [];
  const total = documentsQuery.data?.total ?? 0;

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

  const reprocess = useMutation({
    mutationFn: (id: string) => api.reprocessDocument(id),
    onSuccess: () => {
      toast.success("Re-indexing queued");
      invalidate();
    },
    onError: (e) => toast.error("Could not reprocess", asMessage(e)),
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

  const download = async (doc: DocumentRecord) => {
    try {
      await api.downloadDocument(doc.id, doc.original_filename);
    } catch (e) {
      toast.error("Download failed", asMessage(e));
    }
  };

  const canModify = (doc: DocumentRecord) => isAdmin || doc.uploader?.id === user?.id;

  const activeFilters = [status, collectionId, tag, search, category, boilerModelId].filter(
    Boolean,
  ).length;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Document Centre"
        description="Every indexed document, its processing state and its searchable chunks."
        actions={
          <>
            {isAdmin && (
              <Button variant="outline" onClick={() => setCollectionsOpen(true)}>
                <FolderPlus />
                Collections
              </Button>
            )}
            <Button onClick={() => setUploadOpen(true)}>
              <UploadCloud />
              Upload
            </Button>
          </>
        }
      />

      {/* Collection strip */}
      <div className="flex flex-wrap gap-2">
        <CollectionChip
          label="All documents"
          count={total}
          active={!collectionId}
          onClick={() => setParam("collection", "")}
        />
        {collections.map((collection) => (
          <CollectionChip
            key={collection.id}
            label={collection.name}
            count={collection.document_count}
            color={collection.color}
            active={collectionId === collection.id}
            onClick={() =>
              setParam("collection", collectionId === collection.id ? "" : collection.id)
            }
          />
        ))}
      </div>

      <Card>
        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
          <div className="relative min-w-56 flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search titles, filenames and descriptions…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <Select
            className="w-40"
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
            className="w-48"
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
          <Select className="w-40" value={tag} onChange={(e) => setParam("tag", e.target.value)}>
            <option value="">Any tag</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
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

        {/* Bulk bar */}
        {selected.size > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-border bg-primary/5 px-4 py-2.5 text-sm">
            <span className="font-medium">
              {selected.size} selected
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Clear selection
              </Button>
              {isAdmin && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setBulkDeleting(true)}
                >
                  <Trash2 />
                  Delete
                </Button>
              )}
            </div>
          </div>
        )}

        {documentsQuery.isLoading ? (
          <LoadingBlock label="Loading documents…" />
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
            title={activeFilters ? "No documents match those filters" : "No documents yet"}
            description={
              activeFilters
                ? "Try clearing a filter or widening your search."
                : "Upload manuals, maintenance logs or compliance records to start building the knowledge base."
            }
            action={
              activeFilters ? undefined : (
                <Button onClick={() => setUploadOpen(true)}>
                  <UploadCloud />
                  Upload documents
                </Button>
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
                  <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Collection</th>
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
                    className="border-b border-border last:border-0 hover:bg-accent/40"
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
                                <Badge variant="primary">+{doc.boiler_models.length - 2}</Badge>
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
                      {doc.status === "failed" && doc.error_message && (
                        <p
                          className="mt-1 max-w-56 truncate text-xs text-destructive"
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
                    <td className="hidden px-2 py-3 lg:table-cell">
                      {doc.collection ? (
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-medium",
                            collectionColor(doc.collection.color),
                          )}
                        >
                          {doc.collection.name}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">Unfiled</span>
                      )}
                    </td>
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

      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        collections={collections}
        defaultCollectionId={collectionId || undefined}
        defaultCategory={(category as DocumentCategory) || undefined}
        defaultBoilerModels={boilerModels?.items.filter((m) => m.id === boilerModelId)}
      />

      {editing && (
        <EditDocumentDialog
          document={editing}
          collections={collections}
          onClose={() => setEditing(null)}
        />
      )}

      <CollectionsDialog
        open={collectionsOpen}
        onClose={() => setCollectionsOpen(false)}
        collections={collections}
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

function CollectionChip({
  label,
  count,
  color,
  active,
  onClick,
}: {
  label: string;
  count: number;
  color?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors",
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border bg-card hover:bg-accent",
      )}
    >
      {color && <span className={cn("size-2 rounded-full", collectionColor(color))} />}
      {label}
      <span className="text-xs text-muted-foreground">{count}</span>
    </button>
  );
}

function RowMenu({
  onDownload,
  onReprocess,
  onEdit,
  onDelete,
}: {
  onDownload: () => void;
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
  collections,
  onClose,
}: {
  document: DocumentRecord;
  collections: Collection[];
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
          <Field label="Collection" htmlFor="coll">
            <Select
              id="coll"
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
            >
              <option value="">Unfiled</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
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

function CollectionsDialog({
  open,
  onClose,
  collections,
}: {
  open: boolean;
  onClose: () => void;
  collections: Collection[];
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [color, setColor] = useState("slate");
  const [pendingDelete, setPendingDelete] = useState<Collection | null>(null);

  const colors = useMemo(
    () => ["slate", "amber", "emerald", "sky", "violet", "rose"],
    [],
  );

  const create = useMutation({
    mutationFn: () => api.createCollection({ name: name.trim(), color }),
    onSuccess: () => {
      toast.success("Collection created");
      setName("");
      queryClient.invalidateQueries({ queryKey: ["collections"] });
    },
    onError: (e) => toast.error("Could not create", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCollection(id),
    onSuccess: (response) => {
      toast.success(response.detail);
      setPendingDelete(null);
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  return (
    <>
      <Dialog open={open} onClose={onClose} title="Collections" size="md">
        <div className="space-y-5">
          <div className="space-y-3 rounded-lg border border-border p-3">
            <Field label="New collection" htmlFor="cname">
              <Input
                id="cname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Emissions Reports"
              />
            </Field>
            <div className="flex items-center gap-2">
              {colors.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  aria-label={c}
                  className={cn(
                    "size-6 rounded-full ring-offset-2 ring-offset-[var(--card)]",
                    collectionColor(c),
                    color === c && "ring-2 ring-primary",
                  )}
                />
              ))}
              <Button
                className="ml-auto"
                size="sm"
                disabled={!name.trim()}
                loading={create.isPending}
                onClick={() => create.mutate()}
              >
                Add
              </Button>
            </div>
          </div>

          <ul className="space-y-1.5">
            {collections.map((collection) => (
              <li
                key={collection.id}
                className="flex items-center gap-3 rounded-md border border-border px-3 py-2"
              >
                <span
                  className={cn("size-2.5 rounded-full", collectionColor(collection.color))}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{collection.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {collection.document_count} document(s)
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setPendingDelete(collection)}
                  aria-label={`Delete ${collection.name}`}
                >
                  <Trash2 className="text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.id)}
        loading={remove.isPending}
        title="Delete collection?"
        message={`Documents in "${pendingDelete?.name}" are kept and moved to Unfiled.`}
      />
    </>
  );
}

export type { DocumentStatus };
