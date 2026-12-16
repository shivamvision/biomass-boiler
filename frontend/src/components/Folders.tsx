/**
 * Folder explorer building blocks for the Document Centre: the breadcrumb
 * trail, folder tiles, an indented folder <select>, a tree picker for "Move
 * to…", and the create/rename dialog.
 *
 * Drag and drop uses two custom MIME types so documents and folders can be
 * dropped on tiles and breadcrumb items alike.
 */

import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Home,
  MoreHorizontal,
  Pencil,
  Trash2,
  FolderInput,
} from "lucide-react";
import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ROOT_LABEL, type FolderTree } from "@/lib/folders";
import { COLLECTION_COLOR_NAMES, cn, collectionColor } from "@/lib/utils";
import type { Collection } from "@/types";

/* ------------------------------------------------------------ drag & drop */

export const DOCUMENTS_DRAG_TYPE = "application/x-bb-documents";
export const FOLDER_DRAG_TYPE = "application/x-bb-folder";

export interface DropPayload {
  documentIds?: string[];
  folderId?: string;
}

export function readDrop(event: DragEvent): DropPayload | null {
  const docs = event.dataTransfer.getData(DOCUMENTS_DRAG_TYPE);
  if (docs) {
    try {
      const ids = JSON.parse(docs) as unknown;
      if (Array.isArray(ids) && ids.every((id) => typeof id === "string")) {
        return { documentIds: ids as string[] };
      }
    } catch {
      /* not ours */
    }
  }
  const folder = event.dataTransfer.getData(FOLDER_DRAG_TYPE);
  if (folder) return { folderId: folder };
  return null;
}

export function isOurDrag(event: DragEvent): boolean {
  const types = Array.from(event.dataTransfer.types);
  return types.includes(DOCUMENTS_DRAG_TYPE) || types.includes(FOLDER_DRAG_TYPE);
}

/**
 * Shared behaviour for anything documents or folders can be dropped on.
 * `onDrop` receives the parsed payload; the hook tracks the hover highlight.
 */
export function useDropTarget(onDrop: (payload: DropPayload) => void, enabled = true) {
  const [over, setOver] = useState(false);
  if (!enabled) return { over: false, handlers: {} };
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (!isOurDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (!over) setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent) => {
        if (!isOurDrag(event)) return;
        event.preventDefault();
        setOver(false);
        const payload = readDrop(event);
        if (payload) onDrop(payload);
      },
    },
  };
}

/* ------------------------------------------------------------- breadcrumb */

function Crumb({
  label,
  icon,
  current,
  onClick,
  onDrop,
}: {
  label: string;
  icon?: ReactNode;
  current: boolean;
  onClick: () => void;
  onDrop?: (payload: DropPayload) => void;
}) {
  const drop = useDropTarget((payload) => onDrop?.(payload), Boolean(onDrop) && !current);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={current}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex max-w-56 items-center gap-1.5 truncate rounded-md px-2 py-1 text-sm transition-colors",
        current
          ? "font-semibold text-foreground"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
        drop.over && "bg-primary/10 text-primary ring-1 ring-primary",
      )}
      {...drop.handlers}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

/** Documents › Boiler Manuals › HERZ. Every ancestor is a link and a drop target. */
export function FolderBreadcrumb({
  path,
  onNavigate,
  onDropOn,
}: {
  path: Collection[];
  onNavigate: (folderId: string | null) => void;
  /** Called with the target folder (null = top level) when something is dropped on it. */
  onDropOn?: (folderId: string | null, payload: DropPayload) => void;
}) {
  // Long trails collapse the middle so the current folder always stays visible.
  const collapsed = path.length > 4;
  const visible = collapsed ? [path[0]!, ...path.slice(-2)] : path;

  return (
    <nav aria-label="Folder path" className="flex flex-wrap items-center gap-0.5">
      <Crumb
        label={ROOT_LABEL}
        icon={<Home className="size-4 shrink-0" />}
        current={path.length === 0}
        onClick={() => onNavigate(null)}
        onDrop={onDropOn ? (payload) => onDropOn(null, payload) : undefined}
      />
      {visible.map((folder, index) => (
        <span key={folder.id} className="flex items-center gap-0.5">
          <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
          {collapsed && index === 1 && (
            <>
              <span className="px-1 text-sm text-muted-foreground" title={path.slice(1, -2).map((f) => f.name).join(" / ")}>
                …
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
            </>
          )}
          <Crumb
            label={folder.name}
            current={index === visible.length - 1}
            onClick={() => onNavigate(folder.id)}
            onDrop={onDropOn ? (payload) => onDropOn(folder.id, payload) : undefined}
          />
        </span>
      ))}
    </nav>
  );
}

/* ------------------------------------------------------------ folder tile */

export function FolderIcon({
  color,
  open,
  className,
}: {
  color: string;
  open?: boolean;
  className?: string;
}) {
  const Icon = open ? FolderOpen : Folder;
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-lg",
        collectionColor(color),
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

export function folderMeta(folder: Collection): string {
  const parts: string[] = [];
  if (folder.child_count) {
    parts.push(`${folder.child_count} folder${folder.child_count === 1 ? "" : "s"}`);
  }
  parts.push(
    `${folder.total_document_count} document${folder.total_document_count === 1 ? "" : "s"}`,
  );
  return parts.join(" · ");
}

export function FolderTile({
  folder,
  onOpen,
  onRename,
  onMove,
  onDelete,
  onDropInto,
  draggable,
}: {
  folder: Collection;
  onOpen: () => void;
  onRename?: () => void;
  onMove?: () => void;
  onDelete?: () => void;
  onDropInto?: (payload: DropPayload) => void;
  draggable?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const drop = useDropTarget(
    (payload) => {
      // Dropping a folder on itself is a no-op.
      if (payload.folderId === folder.id) return;
      onDropInto?.(payload);
    },
    Boolean(onDropInto),
  );

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menuOpen]);

  const hasMenu = Boolean(onRename || onMove || onDelete);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      draggable={draggable}
      onDragStart={(event) => {
        if (!draggable) return;
        event.dataTransfer.setData(FOLDER_DRAG_TYPE, folder.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      className={cn(
        "group relative flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-card p-3 text-left shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        drop.over && "border-primary bg-primary/10 ring-1 ring-primary",
      )}
      {...drop.handlers}
    >
      <FolderIcon color={folder.color} open={drop.over} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={folder.name}>
          {folder.name}
        </p>
        <p className="truncate text-xs text-muted-foreground">{folderMeta(folder)}</p>
      </div>
      {hasMenu && (
        <div className="relative" onClick={(event) => event.stopPropagation()}>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 opacity-60 group-hover:opacity-100"
            aria-label={`Actions for ${folder.name}`}
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((open) => !open);
            }}
          >
            <MoreHorizontal />
          </Button>
          {menuOpen && (
            <div className="absolute right-0 top-9 z-20 w-44 overflow-hidden rounded-md border border-border bg-card py-1 shadow-lg">
              {onRename && (
                <TileMenuItem icon={<Pencil className="size-4" />} onClick={onRename}>
                  Rename / colour
                </TileMenuItem>
              )}
              {onMove && (
                <TileMenuItem icon={<FolderInput className="size-4" />} onClick={onMove}>
                  Move to…
                </TileMenuItem>
              )}
              {onDelete && (
                <TileMenuItem
                  icon={<Trash2 className="size-4" />}
                  onClick={onDelete}
                  className="text-destructive"
                >
                  Delete folder
                </TileMenuItem>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TileMenuItem({
  icon,
  children,
  onClick,
  className,
}: {
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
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

/* ---------------------------------------------------------- folder select */

/**
 * A plain <select> over the whole tree, indented by depth. "" is the top level.
 * `excludeIds` hides folders that are not valid targets (a folder's own subtree
 * when moving it).
 */
export function FolderSelect({
  tree,
  value,
  onChange,
  excludeIds,
  rootLabel = `${ROOT_LABEL} (top level)`,
  id,
  className,
}: {
  tree: FolderTree;
  value: string;
  onChange: (folderId: string) => void;
  excludeIds?: Set<string>;
  rootLabel?: string;
  id?: string;
  className?: string;
}) {
  return (
    <Select id={id} className={className} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{rootLabel}</option>
      {tree.flattened
        .filter(({ folder }) => !excludeIds?.has(folder.id))
        .map(({ folder, depth }) => (
          <option key={folder.id} value={folder.id}>
            {"  ".repeat(depth)}
            {depth > 0 ? "└ " : ""}
            {folder.name}
          </option>
        ))}
    </Select>
  );
}

/* ----------------------------------------------------------- tree picker */

function TreeNode({
  tree,
  folder,
  depth,
  selected,
  disabledIds,
  expanded,
  onToggle,
  onSelect,
}: {
  tree: FolderTree;
  folder: Collection;
  depth: number;
  selected: string | null;
  disabledIds: Set<string>;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const children = tree.childrenOf(folder.id);
  const isOpen = expanded.has(folder.id);
  const disabled = disabledIds.has(folder.id);
  const isSelected = selected === folder.id;

  return (
    <li>
      <div
        className={cn(
          "flex items-center gap-1 rounded-md pr-2 text-sm",
          isSelected ? "bg-primary/10 text-primary" : "hover:bg-accent",
          disabled && "opacity-50",
        )}
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
      >
        <button
          type="button"
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground",
            children.length === 0 && "invisible",
          )}
          onClick={() => onToggle(folder.id)}
          aria-label={isOpen ? "Collapse" : "Expand"}
        >
          {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSelect(folder.id)}
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left disabled:cursor-not-allowed"
        >
          <span className={cn("flex size-6 items-center justify-center rounded", collectionColor(folder.color))}>
            {isOpen ? <FolderOpen className="size-3.5" /> : <Folder className="size-3.5" />}
          </span>
          <span className="truncate">{folder.name}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">
            {folder.total_document_count}
          </span>
        </button>
      </div>
      {isOpen && children.length > 0 && (
        <ul>
          {children.map((child) => (
            <TreeNode
              key={child.id}
              tree={tree}
              folder={child}
              depth={depth + 1}
              selected={selected}
              disabledIds={disabledIds}
              expanded={expanded}
              onToggle={onToggle}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** "Move to…" dialog: pick any folder in the tree, or the top level. */
export function FolderPickerDialog({
  open,
  onClose,
  onPick,
  tree,
  title,
  description,
  initialId = null,
  disabledIds,
  loading,
  confirmLabel = "Move here",
}: {
  open: boolean;
  onClose: () => void;
  onPick: (folderId: string | null) => void;
  tree: FolderTree;
  title: string;
  description?: string;
  /** Pre-selected folder; null for the top level. */
  initialId?: string | null;
  /** Folders that cannot be chosen (greyed out). */
  disabledIds?: Set<string>;
  loading?: boolean;
  confirmLabel?: string;
}) {
  const [selected, setSelected] = useState<string | null>(initialId);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Start with the path to the initial folder open, plus the first level.
  useEffect(() => {
    if (!open) return;
    setSelected(initialId);
    const initial = new Set<string>(tree.childrenOf(null).map((f) => f.id));
    for (const folder of tree.pathTo(initialId)) initial.add(folder.id);
    setExpanded(initial);
  }, [open, initialId, tree]);

  const disabled = useMemo(() => disabledIds ?? new Set<string>(), [disabledIds]);
  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const roots = tree.childrenOf(null);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={() => onPick(selected)} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <ul className="scrollbar-thin max-h-80 space-y-0.5 overflow-y-auto rounded-md border border-border p-1">
        <li>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
              selected === null ? "bg-primary/10 text-primary" : "hover:bg-accent",
            )}
          >
            <span className="flex size-6 items-center justify-center rounded bg-muted text-muted-foreground">
              <Home className="size-3.5" />
            </span>
            {ROOT_LABEL} (top level)
          </button>
        </li>
        {roots.map((folder) => (
          <TreeNode
            key={folder.id}
            tree={tree}
            folder={folder}
            depth={0}
            selected={selected}
            disabledIds={disabled}
            expanded={expanded}
            onToggle={toggle}
            onSelect={setSelected}
          />
        ))}
        {roots.length === 0 && (
          <li className="px-2 py-3 text-center text-sm text-muted-foreground">
            No folders yet. Create one first.
          </li>
        )}
      </ul>
    </Dialog>
  );
}

/* --------------------------------------------------- create / rename form */

export interface FolderFormValues {
  name: string;
  color: string;
  description: string;
}

export function FolderDialog({
  open,
  onClose,
  onSubmit,
  loading,
  title,
  description,
  initial,
  submitLabel,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (values: FolderFormValues) => void;
  loading?: boolean;
  title: string;
  description?: string;
  initial?: Partial<FolderFormValues>;
  submitLabel: string;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? "slate");
  const [desc, setDesc] = useState(initial?.description ?? "");

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? "");
    setColor(initial?.color ?? "slate");
    setDesc(initial?.description ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = () => {
    if (!name.trim()) return;
    onSubmit({ name: name.trim(), color, description: desc.trim() });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={submit} loading={loading} disabled={!name.trim()}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Folder name" htmlFor="folder-name">
          <Input
            id="folder-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. HERZ Pelletstar"
          />
        </Field>
        <Field label="Colour">
          <div className="flex items-center gap-2">
            {COLLECTION_COLOR_NAMES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={c}
                aria-pressed={color === c}
                className={cn(
                  "size-7 rounded-full ring-offset-2 ring-offset-[var(--card)]",
                  collectionColor(c),
                  color === c && "ring-2 ring-primary",
                )}
              />
            ))}
          </div>
        </Field>
        <Field label="Description" htmlFor="folder-desc" hint="Optional. Shown under the folder name when you open it.">
          <Textarea id="folder-desc" value={desc} onChange={(e) => setDesc(e.target.value)} />
        </Field>
        <button type="submit" className="hidden" aria-hidden />
      </form>
    </Dialog>
  );
}
