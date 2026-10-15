import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Flame,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search as SearchIcon,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { BoilerModelPhoto } from "@/components/ApiImage";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Label, Select, Textarea } from "@/components/ui/form";
import {
  Badge,
  Card,
  EmptyState,
  LoadingBlock,
  Pagination,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { useApiImage } from "@/hooks/useApiImage";
import { useDebounced } from "@/hooks/useDebounced";
import { ApiError, api } from "@/lib/api";
import {
  BOILER_FEATURE_LABELS,
  BOILER_FEATURE_OPTIONS,
  outputRangeLabel,
} from "@/lib/labels";
import { formatNumber } from "@/lib/utils";
import type { BoilerFeature, BoilerModel, BoilerModelInput, SpecificationRow } from "@/types";

const PAGE_SIZE = 20;

export function BoilerModelsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();

  const page = Number(params.get("page") ?? 1);
  const active = params.get("active") ?? "";
  const categoryId = params.get("category") ?? "";
  const [searchInput, setSearchInput] = useState(params.get("q") ?? "");
  const search = useDebounced(searchInput, 300);

  const [editing, setEditing] = useState<BoilerModel | "new" | null>(null);
  const [deleting, setDeleting] = useState<BoilerModel | null>(null);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  const modelsQuery = useQuery({
    queryKey: ["boiler-models", { page, search, active, categoryId }],
    queryFn: () =>
      api.listBoilerModels({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        category_id: categoryId || undefined,
        is_active: active === "" ? undefined : active === "true",
      }),
  });

  const { data: boilerCategories = [] } = useQuery({
    queryKey: ["boiler-categories"],
    queryFn: api.listBoilerCategories,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["boiler-models"] });

  const toggleActive = useMutation({
    mutationFn: (model: BoilerModel) =>
      api.updateBoilerModel(model.id, { is_active: !model.is_active }),
    onSuccess: (model) => {
      toast.success(model.is_active ? "Model restored" : "Model archived");
      invalidate();
    },
    onError: (e) => toast.error("Could not update", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteBoilerModel(id),
    onSuccess: (response) => {
      toast.success(response.detail);
      setDeleting(null);
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  const models = modelsQuery.data?.items ?? [];
  const total = modelsQuery.data?.total ?? 0;
  const filtered = Boolean(search || active || categoryId);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Boiler Models"
        description="The product catalogue engineers browse in the mobile app. Link documents to models from the Document Centre."
        actions={
          isAdmin && (
            <Button onClick={() => setEditing("new")}>
              <Plus />
              New model
            </Button>
          )
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
          <div className="relative min-w-56 flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search name, model number, manufacturer or series…"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (page !== 1) setParam("page", "");
              }}
            />
          </div>
          <Select
            className="w-44"
            value={categoryId}
            onChange={(e) => setParam("category", e.target.value)}
          >
            <option value="">Any category</option>
            {boilerCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name} ({category.model_count})
              </option>
            ))}
          </Select>
          {isAdmin && (
            <Select
              className="w-40"
              value={active}
              onChange={(e) => setParam("active", e.target.value)}
            >
              <option value="">Active & archived</option>
              <option value="true">Active</option>
              <option value="false">Archived</option>
            </Select>
          )}
          {filtered && (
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

        {modelsQuery.isLoading ? (
          <LoadingBlock label="Loading boiler models…" />
        ) : modelsQuery.isError ? (
          <EmptyState
            icon={<X className="size-5" />}
            title="Could not load boiler models"
            description={asMessage(modelsQuery.error)}
            action={
              <Button variant="outline" onClick={() => modelsQuery.refetch()}>
                Try again
              </Button>
            }
          />
        ) : models.length === 0 ? (
          <EmptyState
            icon={<Flame className="size-5" />}
            title={filtered ? "No models match those filters" : "No boiler models yet"}
            description={
              filtered
                ? "Try clearing a filter or widening your search."
                : "Add the boiler models your engineers service so documentation and issues can be linked to them."
            }
            action={
              !filtered && isAdmin ? (
                <Button onClick={() => setEditing("new")}>
                  <Plus />
                  Add a model
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Model</th>
                  <th className="hidden px-2 py-2.5 font-medium md:table-cell">Category</th>
                  <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Manufacturer</th>
                  <th className="hidden px-2 py-2.5 font-medium xl:table-cell">Series</th>
                  <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Fuel</th>
                  <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Output</th>
                  <th className="px-2 py-2.5 font-medium">Documents</th>
                  <th className="px-2 py-2.5 font-medium">State</th>
                  {isAdmin && <th className="w-24 px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody>
                {models.map((model) => (
                  <tr
                    key={model.id}
                    className="border-b border-border last:border-0 hover:bg-accent/40"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <BoilerModelPhoto imageUrl={model.image_url} className="size-11" />
                        <div className="min-w-0">
                          <Link
                            to={`/documents?boiler_model=${model.id}`}
                            className="block font-medium hover:text-primary hover:underline"
                            title="Show this model's documents"
                          >
                            {model.name}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {model.model_number ?? "No model number"}
                          </p>
                          {model.features.length > 0 && (
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {model.features.map((f) => BOILER_FEATURE_LABELS[f]).join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-2 py-3 md:table-cell">
                      {model.category ? (
                        <button
                          onClick={() =>
                            setParam(
                              "category",
                              categoryId === model.category!.id ? "" : model.category!.id,
                            )
                          }
                          title={`Filter by ${model.category.name}`}
                        >
                          <Badge variant="outline">{model.category.name}</Badge>
                        </button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="hidden px-2 py-3 text-muted-foreground lg:table-cell">
                      {model.manufacturer ?? "—"}
                    </td>
                    <td className="hidden px-2 py-3 text-muted-foreground xl:table-cell">
                      {model.series ?? "—"}
                    </td>
                    <td className="hidden px-2 py-3 text-muted-foreground lg:table-cell">
                      {model.fuel_type ?? "—"}
                    </td>
                    <td className="hidden px-2 py-3 text-muted-foreground lg:table-cell">
                      {outputRangeLabel(model) ?? "—"}
                    </td>
                    <td className="px-2 py-3">
                      <Link
                        to={`/documents?boiler_model=${model.id}`}
                        className="text-muted-foreground hover:text-primary hover:underline"
                      >
                        {formatNumber(model.document_count)}
                      </Link>
                    </td>
                    <td className="px-2 py-3">
                      {isAdmin ? (
                        <button
                          onClick={() => toggleActive.mutate(model)}
                          disabled={toggleActive.isPending}
                          title={
                            model.is_active
                              ? "Click to archive: hidden from engineers, history kept"
                              : "Click to restore"
                          }
                        >
                          <Badge variant={model.is_active ? "success" : "outline"}>
                            {model.is_active ? "Active" : "Archived"}
                          </Badge>
                        </button>
                      ) : (
                        <Badge variant={model.is_active ? "success" : "outline"}>
                          {model.is_active ? "Active" : "Archived"}
                        </Badge>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setEditing(model)}
                            aria-label={`Edit ${model.name}`}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => toggleActive.mutate(model)}
                            disabled={toggleActive.isPending}
                            aria-label={
                              model.is_active ? `Archive ${model.name}` : `Restore ${model.name}`
                            }
                            title={model.is_active ? "Archive" : "Restore"}
                          >
                            {model.is_active ? <Archive /> : <ArchiveRestore />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleting(model)}
                            aria-label={`Delete ${model.name}`}
                          >
                            <Trash2 className="text-destructive" />
                          </Button>
                        </div>
                      </td>
                    )}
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

      {editing && (
        <BoilerModelDialog
          model={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title="Delete this boiler model?"
        message={
          <>
            <strong className="text-foreground">{deleting?.name}</strong> will be removed. Its{" "}
            {deleting?.document_count ?? 0} linked document(s) and any issues are kept, just
            unlinked. Archiving instead hides a model from engineers without losing history.
          </>
        }
      />
    </div>
  );
}

const PHOTO_TYPES = "image/png,image/jpeg,image/webp";
const PHOTO_MAX_BYTES = 15 * 1024 * 1024;

function parseKw(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

function BoilerModelDialog({
  model,
  onClose,
}: {
  model: BoilerModel | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    name: model?.name ?? "",
    model_number: model?.model_number ?? "",
    manufacturer: model?.manufacturer ?? "",
    series: model?.series ?? "",
    fuel_type: model?.fuel_type ?? "",
    category_id: model?.category?.id ?? "",
    output_min_kw: model?.output_min_kw != null ? String(model.output_min_kw) : "",
    output_max_kw: model?.output_max_kw != null ? String(model.output_max_kw) : "",
    description: model?.description ?? "",
    is_active: model?.is_active ?? true,
  });
  const [features, setFeatures] = useState<BoilerFeature[]>(model?.features ?? []);
  const [specs, setSpecs] = useState<SpecificationRow[]>(model?.specifications ?? []);
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);

  const { data: fuelTypes = [] } = useQuery({
    queryKey: ["fuel-types"],
    queryFn: api.listFuelTypes,
  });

  const { data: boilerCategories = [] } = useQuery({
    queryKey: ["boiler-categories"],
    queryFn: api.listBoilerCategories,
  });

  const set = (key: keyof typeof form) => (value: string | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  const outputMin = parseKw(form.output_min_kw);
  const outputMax = parseKw(form.output_max_kw);
  const invalidKw = (n: number | null) => n !== null && (Number.isNaN(n) || n < 0);
  const minInvalid = invalidKw(outputMin);
  const maxInvalid = invalidKw(outputMax);
  const rangeInverted =
    !minInvalid && !maxInvalid && outputMin !== null && outputMax !== null && outputMin > outputMax;
  const specsInvalid = specs.some((row) => !row.label.trim() || !row.value.trim());

  const toggleFeature = (feature: BoilerFeature) =>
    setFeatures((current) =>
      current.includes(feature) ? current.filter((f) => f !== feature) : [...current, feature],
    );

  const save = useMutation({
    mutationFn: async () => {
      const blankToNull = (value: string) => value.trim() || null;
      const payload: BoilerModelInput = {
        name: form.name.trim(),
        model_number: blankToNull(form.model_number),
        manufacturer: blankToNull(form.manufacturer),
        series: blankToNull(form.series),
        fuel_type: blankToNull(form.fuel_type),
        category_id: form.category_id || null,
        output_min_kw: outputMin,
        output_max_kw: outputMax,
        description: blankToNull(form.description),
        // Keep the order admins chose in the fixed option list.
        features: BOILER_FEATURE_OPTIONS.map(([key]) => key).filter((key) =>
          features.includes(key),
        ),
        specifications: specs.map((row) => ({
          label: row.label.trim(),
          value: row.value.trim(),
        })),
        is_active: form.is_active,
      };
      const saved = model
        ? await api.updateBoilerModel(model.id, payload)
        : await api.createBoilerModel(payload);

      // The photo is a separate upload, so a new model is created first.
      try {
        if (photo) await api.uploadBoilerModelImage(saved.id, photo);
        else if (removePhoto && model?.image_url) await api.deleteBoilerModelImage(saved.id);
      } catch (error) {
        return { saved, photoError: error };
      }
      return { saved, photoError: null };
    },
    onSuccess: ({ photoError }) => {
      toast.success(model ? "Boiler model updated" : "Boiler model created");
      if (photoError) toast.error("The photo could not be saved", asMessage(photoError));
      queryClient.invalidateQueries({ queryKey: ["boiler-models"] });
      queryClient.invalidateQueries({ queryKey: ["fuel-types"] });
      queryClient.invalidateQueries({ queryKey: ["boiler-categories"] });
      onClose();
    },
    onError: (e) => toast.error("Could not save", asMessage(e)),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={model ? "Edit boiler model" : "New boiler model"}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={!form.name.trim() || minInvalid || maxInvalid || rangeInverted || specsInvalid}
          >
            {model ? "Save changes" : "Create model"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <PhotoField
          currentUrl={removePhoto ? null : (model?.image_url ?? null)}
          file={photo}
          onPick={(file) => {
            if (file.size > PHOTO_MAX_BYTES) {
              toast.error("Photo too large", "Photos are limited to 15 MB.");
              return;
            }
            setPhoto(file);
            setRemovePhoto(false);
          }}
          onRemove={() => {
            setPhoto(null);
            setRemovePhoto(true);
          }}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="bm-name">
            <Input
              id="bm-name"
              value={form.name}
              onChange={(e) => set("name")(e.target.value)}
              placeholder="e.g. BioHeat 200"
              autoFocus
            />
          </Field>
          <Field label="Model number" htmlFor="bm-number">
            <Input
              id="bm-number"
              value={form.model_number}
              onChange={(e) => set("model_number")(e.target.value)}
              placeholder="e.g. BH-200"
            />
          </Field>
          <Field label="Manufacturer" htmlFor="bm-manufacturer">
            <Input
              id="bm-manufacturer"
              value={form.manufacturer}
              onChange={(e) => set("manufacturer")(e.target.value)}
            />
          </Field>
          <Field label="Series" htmlFor="bm-series">
            <Input
              id="bm-series"
              value={form.series}
              onChange={(e) => set("series")(e.target.value)}
            />
          </Field>
          <Field label="Fuel type" htmlFor="bm-fuel" hint="e.g. Wood chip, Pellet, Log">
            <Input
              id="bm-fuel"
              list="bm-fuel-types"
              value={form.fuel_type}
              onChange={(e) => set("fuel_type")(e.target.value)}
            />
            <datalist id="bm-fuel-types">
              {fuelTypes.map((fuel) => (
                <option key={fuel} value={fuel} />
              ))}
            </datalist>
          </Field>
          <Field
            label="Category"
            htmlFor="bm-category"
            hint="Groups the catalogue in the app. Manage the list in Settings → Lists."
          >
            <Select
              id="bm-category"
              value={form.category_id}
              onChange={(e) => set("category_id")(e.target.value)}
            >
              <option value="">Uncategorised</option>
              {boilerCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field
              label="Output from (kW)"
              htmlFor="bm-output-min"
              error={minInvalid ? "Positive number" : undefined}
            >
              <Input
                id="bm-output-min"
                inputMode="decimal"
                value={form.output_min_kw}
                onChange={(e) => set("output_min_kw")(e.target.value)}
                placeholder="351"
              />
            </Field>
            <Field
              label="to (kW)"
              htmlFor="bm-output-max"
              error={
                maxInvalid ? "Positive number" : rangeInverted ? "Below the minimum" : undefined
              }
            >
              <Input
                id="bm-output-max"
                inputMode="decimal"
                value={form.output_max_kw}
                onChange={(e) => set("output_max_kw")(e.target.value)}
                placeholder="501"
              />
            </Field>
          </div>
        </div>
        <Field
          label="Description"
          htmlFor="bm-description"
          hint="One or two lines; shown under the model name in the app."
        >
          <Textarea
            id="bm-description"
            value={form.description}
            onChange={(e) => set("description")(e.target.value)}
          />
        </Field>

        <div className="space-y-2">
          <Label>Feature badges</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            {BOILER_FEATURE_OPTIONS.map(([key, label]) => (
              <Checkbox
                key={key}
                label={label}
                checked={features.includes(key)}
                onChange={() => toggleFeature(key)}
              />
            ))}
          </div>
        </div>

        <SpecificationsEditor rows={specs} onChange={setSpecs} />
        <Checkbox
          label="Active — visible to engineers in the mobile app. Unchecking archives it."
          checked={form.is_active}
          onChange={(e) => set("is_active")(e.target.checked)}
        />
      </div>
    </Dialog>
  );
}

function PhotoField({
  currentUrl,
  file,
  onPick,
  onRemove,
}: {
  currentUrl: string | null;
  file: File | null;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const localUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => {
    return () => {
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [localUrl]);
  const remoteUrl = useApiImage(file ? null : currentUrl);
  const src = localUrl ?? remoteUrl;

  return (
    <div className="flex items-center gap-4">
      <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white">
        {src ? (
          <img src={src} alt="" className="size-full object-contain" />
        ) : (
          <ImageIcon className="size-6 text-muted-foreground" />
        )}
      </div>
      <div className="space-y-2">
        <Label>Product photo</Label>
        <p className="text-xs text-muted-foreground">
          PNG, JPEG or WebP up to 15 MB. A transparent or white background looks best in the app.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
            <UploadCloud />
            {src ? "Replace" : "Upload"}
          </Button>
          {src && (
            <Button variant="ghost" size="sm" onClick={onRemove}>
              <Trash2 className="text-destructive" />
              Remove
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={PHOTO_TYPES}
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) onPick(picked);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}

function SpecificationsEditor({
  rows,
  onChange,
}: {
  rows: SpecificationRow[];
  onChange: (rows: SpecificationRow[]) => void;
}) {
  const update = (index: number, patch: Partial<SpecificationRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Specifications</Label>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange([...rows, { label: "", value: "" }])}
          disabled={rows.length >= 60}
        >
          <Plus />
          Add row
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Rows appear on the Specifications tab in the app, e.g. “Efficiency — 94.5 %”.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((row, index) => (
            <li key={index} className="flex items-center gap-1.5">
              <Input
                className="w-2/5"
                placeholder="Label"
                value={row.label}
                maxLength={120}
                onChange={(e) => update(index, { label: e.target.value })}
                aria-label={`Specification ${index + 1} label`}
              />
              <Input
                className="flex-1"
                placeholder="Value"
                value={row.value}
                maxLength={500}
                onChange={(e) => update(index, { value: e.target.value })}
                aria-label={`Specification ${index + 1} value`}
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => move(index, -1)}
                disabled={index === 0}
                aria-label="Move up"
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => move(index, 1)}
                disabled={index === rows.length - 1}
                aria-label="Move down"
              >
                <ArrowDown />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onChange(rows.filter((_, i) => i !== index))}
                aria-label="Remove row"
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {rows.some((row) => !row.label.trim() || !row.value.trim()) && (
        <p className="text-xs text-destructive">Fill in or remove empty specification rows.</p>
      )}
    </div>
  );
}

function asMessage(error: unknown): string | undefined {
  return error instanceof ApiError ? error.message : undefined;
}
