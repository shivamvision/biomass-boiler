import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

import { api } from "@/lib/api";
import { categoryBadgeClass, humanizeSlug } from "@/lib/labels";
import type { CategoryCount, DocumentCategory } from "@/types";

/** Shared key, so the filter dropdowns and every badge hit the cache once. */
export const DOCUMENT_CATEGORIES_KEY = ["document-categories", "all"];

/**
 * Every document category with its document count, newest-first by position.
 * Admins can add and rename these, so nothing is hard-coded in the bundle.
 */
export function useDocumentCategories() {
  return useQuery({
    queryKey: DOCUMENT_CATEGORIES_KEY,
    queryFn: () => api.documentCategories({ ready_only: false }),
    staleTime: 5 * 60_000,
  });
}

export interface CategoryMeta {
  label: string;
  badgeClass: string;
}

/**
 * Resolves a category slug to its label and badge classes. Falls back to a
 * readable version of the slug while the list loads, or if the category was
 * deleted after a document was filed under it.
 */
export function useCategoryMeta(): (category: DocumentCategory) => CategoryMeta {
  const { data } = useDocumentCategories();

  return useCallback(
    (category: DocumentCategory) => {
      const match: CategoryCount | undefined = data?.find((c) => c.value === category);
      return {
        label: match?.label ?? humanizeSlug(category),
        badgeClass: categoryBadgeClass(category, match?.color),
      };
    },
    [data],
  );
}
