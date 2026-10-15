import { FileText, Flame, Image as ImageIcon } from "lucide-react";

import { useApiImage } from "@/hooks/useApiImage";
import { useCategoryMeta } from "@/hooks/useCategories";
import { isImageDocument } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { DocumentRecord } from "@/types";

/** A document's cover thumbnail, or its type icon while loading or when it has none. */
export function DocumentThumb({
  doc,
  className,
}: {
  doc: Pick<DocumentRecord, "thumbnail_url" | "extension" | "title">;
  className?: string;
}) {
  const src = useApiImage(doc.thumbnail_url);
  const Icon = isImageDocument(doc) ? ImageIcon : FileText;
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted",
        className ?? "h-12 w-9",
      )}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-cover object-top" />
      ) : (
        <Icon className="size-4 text-muted-foreground" aria-label={doc.title} />
      )}
    </div>
  );
}

/** A boiler model's product photo, or a flame placeholder. */
export function BoilerModelPhoto({
  imageUrl,
  className,
}: {
  imageUrl: string | null;
  className?: string;
}) {
  const src = useApiImage(imageUrl);
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white",
        className ?? "size-10",
      )}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-contain" />
      ) : (
        <Flame className="size-4 text-muted-foreground" />
      )}
    </div>
  );
}

export function CategoryBadge({ category }: { category: DocumentRecord["category"] }) {
  const meta = useCategoryMeta()(category);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        meta.badgeClass,
      )}
    >
      {meta.label}
    </span>
  );
}
