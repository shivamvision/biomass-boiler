import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Checkbox, Input, Label, Select } from "@/components/ui/form";
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingBlock,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { DOCUMENT_CATEGORIES_KEY } from "@/hooks/useCategories";
import { ApiError, api } from "@/lib/api";
import { CATEGORY_COLOR_OPTIONS, categoryBadgeClass } from "@/lib/labels";
import { cn, formatNumber } from "@/lib/utils";
import type { BoilerCategory, DocumentCategoryItem, FaultType } from "@/types";

type Section = "categories" | "faults" | "boilerCategories";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "categories", label: "Document categories" },
  { id: "faults", label: "Fault types" },
  { id: "boilerCategories", label: "Boiler categories" },
];

export function ListsSettingsPage() {
  const [section, setSection] = useState<Section>("categories");

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Lists"
        description="The lists behind the apps: document categories, fault types and boiler categories. Changes appear in the mobile app on its next refresh."
      />

      <div className="flex gap-1 border-b border-border">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            onClick={() => setSection(item.id)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              section === item.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {section === "categories" && <DocumentCategoriesSection />}
      {section === "faults" && <FaultTypesSection />}
      {section === "boilerCategories" && <BoilerCategoriesSection />}
    </div>
  );
}

function asMessage(error: unknown): string | undefined {
  return error instanceof ApiError ? error.message : undefined;
}

/* ------------------------------------------------------- Document categories */

function DocumentCategoriesSection() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DocumentCategoryItem | null>(null);
  const [creating, setCreating] = useState(false);

  const listQuery = useQuery({
    queryKey: ["document-category-list"],
    queryFn: api.listDocumentCategories,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["document-category-list"] });
    queryClient.invalidateQueries({ queryKey: DOCUMENT_CATEGORIES_KEY });
    queryClient.invalidateQueries({ queryKey: ["documents"] });
  };

  const create = useMutation({
    mutationFn: (values: CategoryForm) =>
      api.createDocumentCategory({
        name: values.name.trim(),
        icon: values.icon.trim() || null,
        color: values.color || null,
        position: Number(values.position) || 100,
      }),
    onSuccess: () => {
      toast.success("Category added");
      setCreating(false);
      invalidate();
    },
    onError: (e) => toast.error("Could not add", asMessage(e)),
  });

  const update = useMutation({
    mutationFn: ({ id, values }: { id: string; values: CategoryForm }) =>
      api.updateDocumentCategory(id, {
        name: values.name.trim(),
        icon: values.icon.trim() || null,
        color: values.color || null,
        position: Number(values.position) || 100,
      }),
    onSuccess: () => {
      toast.success("Category saved");
      setEditingId(null);
      invalidate();
    },
    onError: (e) => toast.error("Could not save", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteDocumentCategory(id),
    onSuccess: (response) => {
      toast.success(response.detail);
      setDeleting(null);
      invalidate();
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle>Document categories</CardTitle>
          <CardDescription>
            The shelves of the documentation library. The slug is fixed once created, because
            documents are filed under it.
          </CardDescription>
        </div>
        <Button variant="outline" onClick={() => setCreating(true)} disabled={creating}>
          <Plus />
          Add category
        </Button>
      </CardHeader>

      {listQuery.isLoading ? (
        <LoadingBlock />
      ) : (
        <div className="divide-y divide-border border-t border-border">
          {creating && (
            <CategoryRowForm
              initial={{ name: "", icon: "", color: "", position: "100" }}
              saving={create.isPending}
              onCancel={() => setCreating(false)}
              onSave={(values) => create.mutate(values)}
            />
          )}

          {listQuery.data?.map((category) =>
            editingId === category.id ? (
              <CategoryRowForm
                key={category.id}
                slug={category.slug}
                initial={{
                  name: category.name,
                  icon: category.icon ?? "",
                  color: category.color ?? "",
                  position: String(category.position),
                }}
                saving={update.isPending}
                onCancel={() => setEditingId(null)}
                onSave={(values) => update.mutate({ id: category.id, values })}
              />
            ) : (
              <div key={category.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                    categoryBadgeClass(category.slug, category.color),
                  )}
                >
                  {category.name}
                </span>
                <code className="font-mono text-xs text-muted-foreground">{category.slug}</code>
                {category.is_system && (
                  <Badge variant="outline" title="Documents fall back to this one">
                    <Lock className="size-3" />
                    Built in
                  </Badge>
                )}
                <span className="ml-auto text-sm text-muted-foreground">
                  {formatNumber(category.document_count)} document(s) · position{" "}
                  {category.position}
                </span>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setEditingId(category.id)}
                    aria-label={`Edit ${category.name}`}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={category.is_system}
                    title={
                      category.is_system
                        ? "This category is built in and cannot be deleted"
                        : undefined
                    }
                    onClick={() => setDeleting(category)}
                    aria-label={`Delete ${category.name}`}
                  >
                    <Trash2 className={category.is_system ? undefined : "text-destructive"} />
                  </Button>
                </div>
              </div>
            ),
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title="Delete this category?"
        message={
          <>
            <strong className="text-foreground">{deleting?.name}</strong> will be removed and its{" "}
            {formatNumber(deleting?.document_count ?? 0)} document(s) moved to{" "}
            <strong className="text-foreground">Other</strong>. No file is deleted.
          </>
        }
      />
    </Card>
  );
}

interface CategoryForm {
  name: string;
  icon: string;
  color: string;
  position: string;
}

function CategoryRowForm({
  slug,
  initial,
  saving,
  onCancel,
  onSave,
}: {
  slug?: string;
  initial: CategoryForm;
  saving: boolean;
  onCancel: () => void;
  onSave: (values: CategoryForm) => void;
}) {
  const [form, setForm] = useState(initial);
  const set = (key: keyof CategoryForm) => (e: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: e.target.value }));
  // The create row and an edit row can be open at once, so ids must differ.
  const uid = `cat-${slug ?? "new"}`;

  return (
    <div className="flex flex-wrap items-end gap-3 bg-accent/30 px-5 py-3">
      <div className="min-w-44 flex-1 space-y-1">
        <Label htmlFor={`${uid}-name`}>Name</Label>
        <Input
          id={`${uid}-name`}
          value={form.name}
          onChange={set("name")}
          autoFocus
          maxLength={120}
        />
      </div>
      <div className="w-44 space-y-1">
        <Label htmlFor={`${uid}-icon`}>Icon</Label>
        <Input
          id={`${uid}-icon`}
          value={form.icon}
          onChange={set("icon")}
          placeholder="book-outline"
          maxLength={40}
        />
      </div>
      <div className="w-36 space-y-1">
        <Label htmlFor={`${uid}-color`}>Colour</Label>
        <Select id={`${uid}-color`} value={form.color} onChange={set("color")}>
          <option value="">Default</option>
          {CATEGORY_COLOR_OPTIONS.map((token) => (
            <option key={token} value={token}>
              {token}
            </option>
          ))}
        </Select>
      </div>
      <div className="w-24 space-y-1">
        <Label htmlFor={`${uid}-position`}>Position</Label>
        <Input
          id={`${uid}-position`}
          inputMode="numeric"
          value={form.position}
          onChange={set("position")}
        />
      </div>
      {slug && (
        <code className="pb-2 font-mono text-xs text-muted-foreground">{slug}</code>
      )}
      <div className="flex gap-1 pb-0.5">
        <Button size="sm" onClick={() => onSave(form)} loading={saving} disabled={!form.name.trim()}>
          <Check />
          Save
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          <X />
          Cancel
        </Button>
      </div>
      <p className="w-full text-xs text-muted-foreground">
        The icon is an Ionicons name used by the mobile app, e.g. <code>build-outline</code>. Lower
        positions sort first.
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- Fault types */

function FaultTypesSection() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<FaultType | null>(null);

  const listQuery = useQuery({
    queryKey: ["fault-types", "all"],
    queryFn: () => api.listFaultTypes({ include_inactive: true }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["fault-types"] });
    queryClient.invalidateQueries({ queryKey: ["fault-stats"] });
  };

  const create = useMutation({
    mutationFn: (values: FaultForm) =>
      api.createFaultType({
        name: values.name.trim(),
        description: values.description.trim() || null,
        position: Number(values.position) || 100,
        is_active: values.is_active,
      }),
    onSuccess: () => {
      toast.success("Fault type added");
      setCreating(false);
      invalidate();
    },
    onError: (e) => toast.error("Could not add", asMessage(e)),
  });

  const update = useMutation({
    mutationFn: ({ id, values }: { id: string; values: FaultForm }) =>
      api.updateFaultType(id, {
        name: values.name.trim(),
        description: values.description.trim() || null,
        position: Number(values.position) || 100,
        is_active: values.is_active,
      }),
    onSuccess: () => {
      toast.success("Fault type saved");
      setEditingId(null);
      invalidate();
    },
    onError: (e) => toast.error("Could not save", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteFaultType(id),
    onSuccess: (response) => {
      toast.success(response.detail);
      setDeleting(null);
      invalidate();
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle>Fault types</CardTitle>
          <CardDescription>
            Engineers pick one when logging a case; the dashboard ranks them. Switching one off
            hides it from new cases without touching existing ones.
          </CardDescription>
        </div>
        <Button variant="outline" onClick={() => setCreating(true)} disabled={creating}>
          <Plus />
          Add fault type
        </Button>
      </CardHeader>

      {listQuery.isLoading ? (
        <LoadingBlock />
      ) : (
        <div className="divide-y divide-border border-t border-border">
          {creating && (
            <FaultRowForm
              initial={{ name: "", description: "", position: "100", is_active: true }}
              saving={create.isPending}
              onCancel={() => setCreating(false)}
              onSave={(values) => create.mutate(values)}
            />
          )}

          {listQuery.data?.map((fault) =>
            editingId === fault.id ? (
              <FaultRowForm
                key={fault.id}
                initial={{
                  name: fault.name,
                  description: fault.description ?? "",
                  position: String(fault.position),
                  is_active: fault.is_active,
                }}
                saving={update.isPending}
                onCancel={() => setEditingId(null)}
                onSave={(values) => update.mutate({ id: fault.id, values })}
              />
            ) : (
              <div key={fault.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {fault.name}{" "}
                    {!fault.is_active && <Badge variant="outline">Not in use</Badge>}
                  </p>
                  {fault.description && (
                    <p className="truncate text-xs text-muted-foreground">{fault.description}</p>
                  )}
                </div>
                <span className="text-sm text-muted-foreground">
                  {formatNumber(fault.issue_count)} case(s) · position {fault.position}
                </span>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setEditingId(fault.id)}
                    aria-label={`Edit ${fault.name}`}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleting(fault)}
                    aria-label={`Delete ${fault.name}`}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                </div>
              </div>
            ),
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title="Delete this fault type?"
        message={
          <>
            <strong className="text-foreground">{deleting?.name}</strong> is removed from the
            picker. Its {formatNumber(deleting?.issue_count ?? 0)} case(s) are kept but lose their
            fault type, which also removes them from the dashboard ranking. Switching it off
            instead keeps the history.
          </>
        }
      />
    </Card>
  );
}

interface FaultForm {
  name: string;
  description: string;
  position: string;
  is_active: boolean;
}

function FaultRowForm({
  initial,
  saving,
  onCancel,
  onSave,
}: {
  initial: FaultForm;
  saving: boolean;
  onCancel: () => void;
  onSave: (values: FaultForm) => void;
}) {
  const [form, setForm] = useState(initial);

  return (
    <div className="flex flex-wrap items-end gap-3 bg-accent/30 px-5 py-3">
      <div className="min-w-44 flex-1 space-y-1">
        <Label htmlFor="fault-name">Name</Label>
        <Input
          id="fault-name"
          value={form.name}
          onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
          autoFocus
          maxLength={120}
        />
      </div>
      <div className="min-w-44 flex-1 space-y-1">
        <Label htmlFor="fault-description">Description</Label>
        <Input
          id="fault-description"
          value={form.description}
          onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
          placeholder="Optional hint shown to engineers"
        />
      </div>
      <div className="w-24 space-y-1">
        <Label htmlFor="fault-position">Position</Label>
        <Input
          id="fault-position"
          inputMode="numeric"
          value={form.position}
          onChange={(e) => setForm((c) => ({ ...c, position: e.target.value }))}
        />
      </div>
      <Checkbox
        className="pb-2"
        label="In use"
        checked={form.is_active}
        onChange={(e) => setForm((c) => ({ ...c, is_active: e.target.checked }))}
      />
      <div className="flex gap-1 pb-0.5">
        <Button size="sm" onClick={() => onSave(form)} loading={saving} disabled={!form.name.trim()}>
          <Check />
          Save
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          <X />
          Cancel
        </Button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- Boiler categories */

function BoilerCategoriesSection() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<BoilerCategory | null>(null);

  const listQuery = useQuery({
    queryKey: ["boiler-categories"],
    queryFn: api.listBoilerCategories,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["boiler-categories"] });
    queryClient.invalidateQueries({ queryKey: ["boiler-models"] });
  };

  const create = useMutation({
    mutationFn: (values: BoilerCategoryForm) =>
      api.createBoilerCategory({
        name: values.name.trim(),
        icon: values.icon.trim() || null,
        position: Number(values.position) || 100,
      }),
    onSuccess: () => {
      toast.success("Category added");
      setCreating(false);
      invalidate();
    },
    onError: (e) => toast.error("Could not add", asMessage(e)),
  });

  const update = useMutation({
    mutationFn: ({ id, values }: { id: string; values: BoilerCategoryForm }) =>
      api.updateBoilerCategory(id, {
        name: values.name.trim(),
        icon: values.icon.trim() || null,
        position: Number(values.position) || 100,
      }),
    onSuccess: () => {
      toast.success("Category saved");
      setEditingId(null);
      invalidate();
    },
    onError: (e) => toast.error("Could not save", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteBoilerCategory(id),
    onSuccess: (response) => {
      toast.success(response.detail);
      setDeleting(null);
      invalidate();
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle>Boiler categories</CardTitle>
          <CardDescription>
            How the catalogue is grouped for engineers, e.g. Pellet Boilers or Wood Chip Boilers.
          </CardDescription>
        </div>
        <Button variant="outline" onClick={() => setCreating(true)} disabled={creating}>
          <Plus />
          Add category
        </Button>
      </CardHeader>

      {listQuery.isLoading ? (
        <LoadingBlock />
      ) : (
        <div className="divide-y divide-border border-t border-border">
          {creating && (
            <BoilerCategoryRowForm
              initial={{ name: "", icon: "", position: "100" }}
              saving={create.isPending}
              onCancel={() => setCreating(false)}
              onSave={(values) => create.mutate(values)}
            />
          )}

          {listQuery.data?.map((category) =>
            editingId === category.id ? (
              <BoilerCategoryRowForm
                key={category.id}
                slug={category.slug}
                initial={{
                  name: category.name,
                  icon: category.icon ?? "",
                  position: String(category.position),
                }}
                saving={update.isPending}
                onCancel={() => setEditingId(null)}
                onSave={(values) => update.mutate({ id: category.id, values })}
              />
            ) : (
              <div key={category.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <p className="text-sm font-medium">{category.name}</p>
                <code className="font-mono text-xs text-muted-foreground">{category.slug}</code>
                <span className="ml-auto text-sm text-muted-foreground">
                  {formatNumber(category.model_count)} model(s) · position {category.position}
                </span>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setEditingId(category.id)}
                    aria-label={`Edit ${category.name}`}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleting(category)}
                    aria-label={`Delete ${category.name}`}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                </div>
              </div>
            ),
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title="Delete this category?"
        message={
          <>
            <strong className="text-foreground">{deleting?.name}</strong> is removed. Its{" "}
            {formatNumber(deleting?.model_count ?? 0)} boiler model(s) are kept and become
            uncategorised.
          </>
        }
      />
    </Card>
  );
}

interface BoilerCategoryForm {
  name: string;
  icon: string;
  position: string;
}

function BoilerCategoryRowForm({
  slug,
  initial,
  saving,
  onCancel,
  onSave,
}: {
  slug?: string;
  initial: BoilerCategoryForm;
  saving: boolean;
  onCancel: () => void;
  onSave: (values: BoilerCategoryForm) => void;
}) {
  const [form, setForm] = useState(initial);

  return (
    <div className="flex flex-wrap items-end gap-3 bg-accent/30 px-5 py-3">
      <div className="min-w-44 flex-1 space-y-1">
        <Label htmlFor="bc-name">Name</Label>
        <Input
          id="bc-name"
          value={form.name}
          onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
          autoFocus
          maxLength={120}
        />
      </div>
      <div className="w-44 space-y-1">
        <Label htmlFor="bc-icon">Icon</Label>
        <Input
          id="bc-icon"
          value={form.icon}
          onChange={(e) => setForm((c) => ({ ...c, icon: e.target.value }))}
          placeholder="leaf-outline"
          maxLength={40}
        />
      </div>
      <div className="w-24 space-y-1">
        <Label htmlFor="bc-position">Position</Label>
        <Input
          id="bc-position"
          inputMode="numeric"
          value={form.position}
          onChange={(e) => setForm((c) => ({ ...c, position: e.target.value }))}
        />
      </div>
      {slug && <code className="pb-2 font-mono text-xs text-muted-foreground">{slug}</code>}
      <div className="flex gap-1 pb-0.5">
        <Button size="sm" onClick={() => onSave(form)} loading={saving} disabled={!form.name.trim()}>
          <Check />
          Save
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          <X />
          Cancel
        </Button>
      </div>
    </div>
  );
}
