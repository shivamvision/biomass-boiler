import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Clock,
  ArrowLeft,
  Download,
  Hash,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { CategoryBadge, DocumentThumb } from "@/components/ApiImage";
import { FolderIcon } from "@/components/Folders";
import { StatusBadge, isInFlight } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
  Pagination,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { useCategoryMeta } from "@/hooks/useCategories";
import { ApiError, api } from "@/lib/api";
import { ROOT_LABEL, buildFolderTree } from "@/lib/folders";
import { boilerModelLabel, isImageDocument } from "@/lib/labels";
import { cn, formatBytes, formatDateTime, formatNumber } from "@/lib/utils";
import type { DocumentStatus } from "@/types";

const CHUNKS_PER_PAGE = 8;

type Tab = "overview" | "text" | "chunks" | "similar" | "versions";

export function DocumentDetailPage() {
  const { documentId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isAdmin, user } = useAuth();
  const categoryMeta = useCategoryMeta();

  const [tab, setTab] = useState<Tab>("overview");
  const [chunkPage, setChunkPage] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const documentQuery = useQuery({
    queryKey: ["document", documentId],
    queryFn: () => api.getDocument(documentId),
    refetchInterval: (query) =>
      query.state.data && isInFlight(query.state.data.status) ? 3000 : false,
  });

  const doc = documentQuery.data;

  // The folder tree, so the header can show where this document is filed.
  const { data: collections = [] } = useQuery({
    queryKey: ["collections"],
    queryFn: api.listCollections,
  });
  const folderPath = buildFolderTree(collections).pathTo(doc?.collection?.id ?? null);

  const chunksQuery = useQuery({
    queryKey: ["chunks", documentId, chunkPage],
    queryFn: () => api.listChunks(documentId, chunkPage, CHUNKS_PER_PAGE),
    enabled: tab === "chunks" && doc?.status === "ready",
  });

  const similarQuery = useQuery({
    queryKey: ["similar", documentId],
    queryFn: () => api.similarDocuments(documentId, 6),
    enabled: tab === "similar" && doc?.status === "ready",
  });

  const reprocess = useMutation({
    mutationFn: () => api.reprocessDocument(documentId),
    onSuccess: () => {
      toast.success("Re-indexing queued");
      queryClient.invalidateQueries({ queryKey: ["document", documentId] });
    },
    onError: (e) => toast.error("Could not reprocess", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteDocument(documentId),
    onSuccess: () => {
      toast.success("Document deleted");
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      navigate("/documents");
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  if (documentQuery.isLoading) return <LoadingBlock label="Loading document…" />;

  if (documentQuery.isError || !doc) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<AlertCircle className="size-5" />}
          title="Document not found"
          description={asMessage(documentQuery.error) ?? "It may have been deleted."}
          action={
            <Button variant="outline" onClick={() => navigate("/documents")}>
              Back to the Document Centre
            </Button>
          }
        />
      </div>
    );
  }

  const canModify = isAdmin || doc.uploader?.id === user?.id;
  const isImage = isImageDocument(doc);

  const tabs: { id: Tab; label: string; disabled?: boolean }[] = [
    { id: "overview", label: "Overview" },
    { id: "versions", label: `Versions (v${doc.version})` },
    { id: "text", label: "Extracted text", disabled: !doc.text_preview },
    { id: "chunks", label: `Chunks (${doc.chunk_count})`, disabled: doc.chunk_count === 0 },
    { id: "similar", label: "Related", disabled: doc.status !== "ready" || isImage },
  ];

  return (
    <div className="space-y-6 p-6">
      {/* Where this document lives: Documents › Folder › Subfolder, each a link. */}
      <nav aria-label="Folder path" className="flex flex-wrap items-center gap-1 text-sm">
        <Link
          to="/documents"
          className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {ROOT_LABEL}
        </Link>
        {folderPath.map((folder) => (
          <span key={folder.id} className="flex items-center gap-1">
            <span className="text-muted-foreground/60">›</span>
            <Link
              to={`/documents?folder=${folder.id}`}
              className="text-muted-foreground hover:text-foreground"
            >
              {folder.name}
            </Link>
          </span>
        ))}
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="flex min-w-0 items-start gap-3">
          <DocumentThumb doc={doc} className="h-24 w-[4.5rem]" />
          <div className="min-w-0 space-y-1.5">
            <h1 className="truncate text-xl font-semibold tracking-tight">{doc.title}</h1>
            <p className="truncate text-sm text-muted-foreground">{doc.original_filename}</p>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={doc.status} />
              <Badge variant="outline" title="Current file version">
                v{doc.version}
              </Badge>
              <Link to={`/documents?category=${doc.category}`}>
                <CategoryBadge category={doc.category} />
              </Link>
              {doc.boiler_models.map((model) => (
                <Link key={model.id} to={`/documents?boiler_model=${model.id}`}>
                  <Badge variant="primary">{boilerModelLabel(model)}</Badge>
                </Link>
              ))}
              {doc.collection && (
                <Link
                  to={`/documents?folder=${doc.collection.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                  title="Open folder"
                >
                  <FolderIcon color={doc.collection.color} className="size-5 rounded [&_svg]:size-3" />
                  {doc.collection.name}
                </Link>
              )}
              {doc.tags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              api
                .downloadDocument(doc.id, doc.original_filename)
                .catch((e) => toast.error("Download failed", asMessage(e)))
            }
          >
            <Download />
            Download
          </Button>
          {canModify && !isImage && (
            <Button
              variant="outline"
              onClick={() => reprocess.mutate()}
              loading={reprocess.isPending}
            >
              <RefreshCw />
              Re-index
            </Button>
          )}
          {canModify && (
            <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 />
              Delete
            </Button>
          )}
        </div>
      </div>

      {doc.status === "pending" && doc.error_message && (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-4">
          <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 text-sm">
            <p className="font-medium">Queued, waiting to retry</p>
            <p className="mt-0.5 break-words text-muted-foreground">{doc.error_message}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              The worker retries on its own once the AI provider accepts requests again.
            </p>
          </div>
        </div>
      )}

      {doc.status === "failed" && doc.error_message && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div className="min-w-0 text-sm">
            <p className="font-medium text-destructive">Indexing failed</p>
            <p className="mt-0.5 break-words text-destructive/90">{doc.error_message}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              Fix the cause, then press Re-index. The stored file is untouched.
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        {tabs.map((item) => (
          <button
            key={item.id}
            disabled={item.disabled}
            onClick={() => setTab(item.id)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors disabled:opacity-40",
              tab === item.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-4 md:grid-cols-2">
          {isImage && (
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle>Preview</CardTitle>
                <CardDescription>
                  Images are stored for viewing and are not AI-indexed.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ImagePreview documentId={doc.id} alt={doc.title} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>File</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <Row label="Type" value={`.${doc.extension} · ${doc.content_type}`} />
              <Row label="Size" value={formatBytes(doc.size_bytes)} />
              <Row label="Pages" value={doc.page_count ? String(doc.page_count) : "—"} />
              <Row label="Characters" value={formatNumber(doc.char_count)} />
              <Row
                label="Checksum"
                value={
                  <code className="break-all font-mono text-xs">
                    {doc.checksum_sha256.slice(0, 32)}…
                  </code>
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Indexing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <Row label="Category" value={categoryMeta(doc.category).label} />
              <Row
                label="Boiler models"
                value={
                  doc.boiler_models.length
                    ? doc.boiler_models.map(boilerModelLabel).join(", ")
                    : "All models (general)"
                }
              />
              <Row
                label="Chunks"
                value={isImage ? "Not indexed (image)" : formatNumber(doc.chunk_count)}
              />
              <Row label="Embedding model" value={doc.embedding_model ?? "—"} />
              <Row label="Indexed at" value={formatDateTime(doc.processed_at)} />
              <Row label="Uploaded by" value={doc.uploader?.full_name ?? "Unknown"} />
              <Row label="Uploaded at" value={formatDateTime(doc.created_at)} />
            </CardContent>
          </Card>

          {doc.description && (
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle>Description</CardTitle>
              </CardHeader>
              <CardContent className="whitespace-pre-wrap text-sm text-muted-foreground">
                {doc.description}
              </CardContent>
            </Card>
          )}

          {Object.keys(doc.doc_metadata ?? {}).length > 0 && (
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle>Extracted metadata</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {Object.entries(doc.doc_metadata).map(([key, value]) => (
                  <Row key={key} label={key} value={String(value) || "—"} />
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "versions" && (
        <VersionsCard
          documentId={doc.id}
          currentVersion={doc.version}
          currentFilename={doc.original_filename}
          currentSize={doc.size_bytes}
          status={doc.status}
          canModify={canModify}
        />
      )}

      {tab === "text" && (
        <Card>
          <CardContent className="pt-5">
            <pre className="scrollbar-thin max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/50 p-4 font-mono text-xs leading-relaxed">
              {doc.text_preview}
            </pre>
            <p className="mt-2 text-xs text-muted-foreground">
              Preview of the extracted text. Long documents are truncated here but indexed in
              full.
            </p>
          </CardContent>
        </Card>
      )}

      {tab === "chunks" && (
        <Card>
          {chunksQuery.isLoading ? (
            <LoadingBlock label="Loading chunks…" />
          ) : (
            <>
              <div className="divide-y divide-border">
                {chunksQuery.data?.items.map((chunk) => (
                  <div key={chunk.id} className="space-y-2 p-4">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Hash className="size-3" />
                      <span>Chunk {chunk.chunk_index}</span>
                      {chunk.page_number && <span>· page {chunk.page_number}</span>}
                      <span>· ~{chunk.token_estimate} tokens</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                      {chunk.content}
                    </p>
                  </div>
                ))}
              </div>
              <Pagination
                page={chunkPage}
                pageSize={CHUNKS_PER_PAGE}
                total={chunksQuery.data?.total ?? 0}
                onPageChange={setChunkPage}
              />
            </>
          )}
        </Card>
      )}

      {tab === "similar" && (
        <Card>
          {similarQuery.isLoading ? (
            <LoadingBlock label="Finding related documents…" />
          ) : !similarQuery.data?.length ? (
            <EmptyState
              title="No related documents"
              description="Index more material and related content will surface here."
            />
          ) : (
            <div className="divide-y divide-border">
              {similarQuery.data.map((hit) => (
                <Link
                  key={hit.chunk_id}
                  to={`/documents/${hit.document_id}`}
                  className="block space-y-1 p-4 hover:bg-accent/40"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-medium">{hit.document_title}</p>
                    <Badge variant="primary">{(hit.score * 100).toFixed(0)}% match</Badge>
                  </div>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{hit.content}</p>
                </Link>
              ))}
            </div>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        title="Delete this document?"
        message="The stored file and every indexed chunk will be removed permanently."
      />
    </div>
  );
}

/**
 * Version history. Replacing a file keeps the title, category and model links,
 * archives the old file here and re-indexes the new one — so the AI only ever
 * quotes the current revision.
 */
function VersionsCard({
  documentId,
  currentVersion,
  currentFilename,
  currentSize,
  status,
  canModify,
}: {
  documentId: string;
  currentVersion: number;
  currentFilename: string;
  currentSize: number;
  status: DocumentStatus;
  canModify: boolean;
}) {
  const toast = useToast();
  const [uploadOpen, setUploadOpen] = useState(false);

  const versionsQuery = useQuery({
    queryKey: ["document-versions", documentId],
    queryFn: () => api.listDocumentVersions(documentId),
  });

  const download = (versionId: string, filename: string) =>
    api
      .downloadDocumentVersion(documentId, versionId, filename)
      .catch((e) => toast.error("Download failed", asMessage(e)));

  return (
    <>
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>Version history</CardTitle>
            <CardDescription>
              Only the current version is searched by the AI assistant. Earlier files stay
              downloadable for reference.
            </CardDescription>
          </div>
          {canModify && (
            <Button variant="outline" onClick={() => setUploadOpen(true)}>
              <UploadCloud />
              Upload new version
            </Button>
          )}
        </CardHeader>

        <div className="divide-y divide-border border-t border-border">
          <div className="flex flex-wrap items-center gap-3 px-5 py-3">
            <Badge variant="primary">v{currentVersion}</Badge>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{currentFilename}</p>
              <p className="text-xs text-muted-foreground">
                Current file · {formatBytes(currentSize)}
                {isInFlight(status) && " · re-indexing…"}
              </p>
            </div>
            <Badge variant="success">In use by the AI</Badge>
          </div>

          {versionsQuery.isLoading ? (
            <LoadingBlock label="Loading history…" />
          ) : (
            versionsQuery.data?.map((version) => (
              <div key={version.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <Badge variant="outline">v{version.version}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{version.original_filename}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatBytes(version.size_bytes)} · replaced{" "}
                    {formatDateTime(version.replaced_at)}
                    {version.replaced_by && ` by ${version.replaced_by.full_name}`}
                  </p>
                  {version.note && (
                    <p className="mt-0.5 text-xs italic text-muted-foreground">{version.note}</p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => download(version.id, version.original_filename)}
                >
                  <Download />
                  Download
                </Button>
              </div>
            ))
          )}

          {versionsQuery.data?.length === 0 && (
            <p className="px-5 py-3 text-sm text-muted-foreground">
              No earlier versions. Uploading a replacement keeps this file here.
            </p>
          )}
        </div>
      </Card>

      {uploadOpen && (
        <NewVersionDialog documentId={documentId} onClose={() => setUploadOpen(false)} />
      )}
    </>
  );
}

function NewVersionDialog({
  documentId,
  onClose,
}: {
  documentId: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");

  const upload = useMutation({
    mutationFn: () => api.uploadDocumentVersion(documentId, file!, note),
    onSuccess: (updated) => {
      toast.success(
        `Version ${updated.version} uploaded`,
        "The new file is being re-indexed; the AI switches to it once that finishes.",
      );
      queryClient.invalidateQueries({ queryKey: ["document", documentId] });
      queryClient.invalidateQueries({ queryKey: ["document-versions", documentId] });
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      onClose();
    },
    onError: (e) => toast.error("Could not upload", asMessage(e)),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title="Upload new version"
      description="The replacement keeps this document's title, category, tags and boiler models. The old file moves into the version history."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => upload.mutate()} loading={upload.isPending} disabled={!file}>
            Replace file
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="File" htmlFor="version-file">
          <Input
            id="version-file"
            type="file"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        <Field
          label="What changed?"
          htmlFor="version-note"
          hint="Shown next to this revision in the history, e.g. “2026 revision, new error codes”."
        >
          <Input
            id="version-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
          />
        </Field>
      </div>
    </Dialog>
  );
}

/** Fetches the image with the auth header and shows it from an object URL. */
function ImagePreview({ documentId, alt }: { documentId: string; alt: string }) {
  const blobQuery = useQuery({
    queryKey: ["document-blob", documentId],
    queryFn: () => api.fetchDocumentBlob(documentId),
    staleTime: Infinity,
  });
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blobQuery.data) return;
    const objectUrl = URL.createObjectURL(blobQuery.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blobQuery.data]);

  if (blobQuery.isError) {
    return (
      <p className="text-sm text-destructive">
        Could not load the image: {asMessage(blobQuery.error) ?? "unknown error"}
      </p>
    );
  }
  if (!url) return <LoadingBlock label="Loading image…" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" title="Open full size">
      <img
        src={url}
        alt={alt}
        className="mx-auto max-h-[60vh] rounded-md border border-border object-contain"
      />
    </a>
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
