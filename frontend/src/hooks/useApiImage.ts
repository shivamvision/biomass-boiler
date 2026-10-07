import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { api } from "@/lib/api";

/**
 * Object URL for an authenticated image the API exposes as a path
 * (document thumbnails, boiler model photos).
 *
 * Blobs are cached by React Query under the versioned path, so the same cover
 * shown in a table and on a detail page is fetched once. The object URL is
 * created per component and revoked when it unmounts or the blob changes.
 */
export function useApiImage(apiPath: string | null | undefined): string | null {
  const { data: blob } = useQuery({
    queryKey: ["api-image", apiPath],
    queryFn: () => api.fetchApiBlob(apiPath!),
    enabled: Boolean(apiPath),
    // Paths carry a version parameter, so a cached blob never goes stale.
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  });

  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  return url;
}
