/**
 * Folder-tree helpers for the document centre.
 *
 * The API returns every folder as a flat list with `parent_id`; the tree is
 * small (tens to a few hundred folders) so the hierarchy is rebuilt here
 * rather than fetched level by level.
 */

import type { Collection } from "@/types";

export interface FolderTree {
  byId: Map<string, Collection>;
  /** Children sorted by name; key `null` holds the top-level folders. */
  childrenOf: (parentId: string | null) => Collection[];
  /** Root first, ending with the folder itself. Empty for an unknown id. */
  pathTo: (folderId: string | null | undefined) => Collection[];
  /** The folder and everything nested under it. */
  subtreeIds: (folderId: string) => Set<string>;
  /** Depth-first list with the depth of each folder, for indented pickers. */
  flattened: { folder: Collection; depth: number }[];
}

export function buildFolderTree(folders: Collection[]): FolderTree {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const children = new Map<string | null, Collection[]>();
  for (const folder of folders) {
    // A parent that no longer exists floats the folder to the top level.
    const key = folder.parent_id && byId.has(folder.parent_id) ? folder.parent_id : null;
    const list = children.get(key) ?? [];
    list.push(folder);
    children.set(key, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }

  const childrenOf = (parentId: string | null) => children.get(parentId) ?? [];

  const pathTo = (folderId: string | null | undefined) => {
    const path: Collection[] = [];
    const seen = new Set<string>();
    let current = folderId ? byId.get(folderId) : undefined;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      path.unshift(current);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
    return path;
  };

  const subtreeIds = (folderId: string) => {
    const ids = new Set<string>([folderId]);
    const queue = [folderId];
    while (queue.length) {
      for (const child of childrenOf(queue.shift()!)) {
        if (!ids.has(child.id)) {
          ids.add(child.id);
          queue.push(child.id);
        }
      }
    }
    return ids;
  };

  const flattened: { folder: Collection; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const folder of childrenOf(parentId)) {
      flattened.push({ folder, depth });
      if (depth < 32) walk(folder.id, depth + 1);
    }
  };
  walk(null, 0);

  return { byId, childrenOf, pathTo, subtreeIds, flattened };
}

/** "Boiler Manuals / HERZ / Pelletstar" for a folder; "" at the top level. */
export function folderPathLabel(tree: FolderTree, folderId: string | null | undefined): string {
  return tree
    .pathTo(folderId)
    .map((f) => f.name)
    .join(" / ");
}

export const ROOT_LABEL = "Documents";
