import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileUp, UploadCloud, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";

import { BoilerModelPicker } from "@/components/BoilerModelPicker";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useDocumentCategories } from "@/hooks/useCategories";
import { ApiError, api } from "@/lib/api";
import { cn, formatBytes } from "@/lib/utils";
import type { BoilerModelBrief, Collection, DocumentCategory, UploadResult } from "@/types";

export function UploadDialog({
  open,
  onClose,
  collections,
  defaultCollectionId,
  defaultCategory,
  defaultBoilerModels,
}: {
  open: boolean;
  onClose: () => void;
  collections: Collection[];
  defaultCollectionId?: string;
  defaultCategory?: DocumentCategory;
  defaultBoilerModels?: BoilerModelBrief[];
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [collectionId, setCollectionId] = useState(defaultCollectionId ?? "");
  const [tags, setTags] = useState("");
  const [description, setDescription] = useState("");
  // "" lets the server decide: images become Images, everything else Other.
  const [category, setCategory] = useState<DocumentCategory | "">(defaultCategory ?? "");
  const [boilerModels, setBoilerModels] = useState<BoilerModelBrief[]>(
    defaultBoilerModels ?? [],
  );
  const [dragging, setDragging] = useState(false);
  const [results, setResults] = useState<UploadResult[] | null>(null);

  // The dialog stays mounted, so pick up the page's current filters each time it opens.
  useEffect(() => {
    if (!open) return;
    setCategory(defaultCategory ?? "");
    setBoilerModels(defaultBoilerModels ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const { data: categories } = useDocumentCategories();

  const { data: supportedTypes } = useQuery({
    queryKey: ["supported-types"],
    queryFn: api.supportedTypes,
    staleTime: Infinity,
    enabled: open,
  });

  const accept = supportedTypes
    ? Object.keys(supportedTypes)
        .map((ext) => `.${ext}`)
        .join(",")
    : undefined;

  const reset = useCallback(() => {
    setFiles([]);
    setTags("");
    setDescription("");
    setResults(null);
    setDragging(false);
  }, []);

  const close = () => {
    reset();
    onClose();
  };

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const next = Array.from(incoming);
    setFiles((current) => {
      // De-duplicate by name+size so double-dropping the same file is harmless.
      const seen = new Set(current.map((f) => `${f.name}:${f.size}`));
      return [...current, ...next.filter((f) => !seen.has(`${f.name}:${f.size}`))];
    });
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer.files);
  };

  const upload = useMutation({
    mutationFn: () =>
      api.uploadDocuments(files, {
        collection_id: collectionId || undefined,
        tags: tags || undefined,
        description: description || undefined,
        category: category || undefined,
        boiler_model_ids: boilerModels.map((m) => m.id),
      }),
    onSuccess: (response) => {
      setResults(response.results);
      setFiles([]);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["document-categories"] });
      queryClient.invalidateQueries({ queryKey: ["boiler-models"] });
      if (response.uploaded) {
        toast.success(
          `${response.uploaded} file${response.uploaded === 1 ? "" : "s"} queued`,
          "Text extraction and embedding run in the background.",
        );
      }
      if (response.failed) {
        toast.error(`${response.failed} file${response.failed === 1 ? "" : "s"} rejected`);
      }
    },
    onError: (error) => {
      toast.error("Upload failed", error instanceof ApiError ? error.message : undefined);
    },
  });

  const totalSize = files.reduce((sum, f) => sum + f.size, 0);

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Upload documents"
      description="Files are stored, text-extracted, chunked and embedded for semantic search. Images are stored for viewing only."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={close}>
            {results ? "Done" : "Cancel"}
          </Button>
          <Button
            onClick={() => upload.mutate()}
            loading={upload.isPending}
            disabled={!files.length}
          >
            <UploadCloud />
            Upload {files.length ? `${files.length} file${files.length === 1 ? "" : "s"}` : ""}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors",
            dragging
              ? "border-primary bg-primary/5"
              : "border-border hover:border-primary/50 hover:bg-accent/40",
          )}
        >
          <FileUp className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">Drop files here, or click to browse</p>
          <p className="text-xs text-muted-foreground">
            {supportedTypes
              ? Object.keys(supportedTypes).join(", ").toUpperCase()
              : "Loading supported types…"}
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={accept}
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {files.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">
                {files.length} file{files.length === 1 ? "" : "s"} selected
              </span>
              <span className="text-muted-foreground">{formatBytes(totalSize)}</span>
            </div>
            <ul className="scrollbar-thin max-h-44 space-y-1 overflow-y-auto">
              {files.map((file) => (
                <li
                  key={`${file.name}:${file.size}`}
                  className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatBytes(file.size)}
                  </span>
                  <button
                    onClick={() =>
                      setFiles((current) => current.filter((f) => f !== file))
                    }
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Collection" htmlFor="collection">
            <Select
              id="collection"
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
            >
              <option value="">Unfiled</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tags" htmlFor="tags" hint="Comma separated, e.g. bb-4200, safety">
            <Input
              id="tags"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="boiler, maintenance"
            />
          </Field>
        </div>

        <Field
          label="Category"
          htmlFor="category"
          hint="Applied to every file in this batch. Automatic puts images under Images and everything else under Other."
        >
          <Select
            id="category"
            value={category}
            onChange={(e) => setCategory(e.target.value as DocumentCategory | "")}
          >
            <option value="">Automatic</option>
            {(categories ?? []).map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Boiler models">
          <BoilerModelPicker value={boilerModels} onChange={setBoilerModels} />
        </Field>

        <Field label="Description" htmlFor="description" hint="Applied to every file in this batch.">
          <Textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional context for these documents"
          />
        </Field>

        {results && (
          <div className="space-y-2 rounded-lg border border-border p-3">
            <p className="text-sm font-medium">Upload results</p>
            <ul className="space-y-1.5">
              {results.map((result) => (
                <li key={result.filename} className="flex items-start gap-2 text-sm">
                  {result.ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{result.filename}</p>
                    {result.error && (
                      <p className="text-xs text-destructive">{result.error}</p>
                    )}
                  </div>
                  {result.ok && <Badge variant="primary">Queued</Badge>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Dialog>
  );
}
