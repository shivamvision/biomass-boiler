/**
 * Typed API client.
 *
 * Handles token storage, transparent access-token refresh (single-flight, so a
 * burst of 401s triggers exactly one refresh call), and turns non-2xx replies
 * into a thrown ApiError carrying FastAPI's `detail`.
 */

import type {
  AskResponse,
  Collection,
  DocumentChunk,
  DocumentDetail,
  DocumentRecord,
  DocumentStats,
  Page,
  ProviderInfo,
  SearchHit,
  SearchResponse,
  TokenPair,
  UploadResponse,
  User,
  UserCreated,
} from "@/types";

const API_BASE = `${import.meta.env.VITE_API_URL ?? ""}/api/v1`;

const ACCESS_KEY = "bb.access_token";
const REFRESH_KEY = "bb.refresh_token";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const tokenStore = {
  get access() {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh: string) {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

/** Fired when refreshing fails, so the app can drop to the login screen. */
export const AUTH_EXPIRED_EVENT = "bb:auth-expired";

function notifyExpired() {
  tokenStore.clear();
  window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    const detail = body?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length) {
      // Pydantic validation errors
      return detail
        .map((e: { loc?: unknown[]; msg?: string }) => {
          const field = Array.isArray(e.loc) ? e.loc.slice(1).join(".") : "";
          return field ? `${field}: ${e.msg}` : e.msg;
        })
        .join("; ");
    }
  } catch {
    /* fall through to the status text */
  }
  return response.statusText || `Request failed (${response.status})`;
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  const refresh_token = tokenStore.refresh;
  if (!refresh_token) return false;

  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token }),
      });
      if (!response.ok) return false;
      const data = (await response.json()) as {
        access_token: string;
        refresh_token: string;
      };
      tokenStore.set(data.access_token, data.refresh_token);
      return true;
    } catch {
      return false;
    } finally {
      // Release the gate on the next microtask so concurrent callers all see
      // the same settled promise before it is cleared.
      queueMicrotask(() => {
        refreshInFlight = null;
      });
    }
  })();

  return refreshInFlight;
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** Set to false for endpoints that must not attempt a refresh (login). */
  auth?: boolean;
  raw?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, auth = true, raw = false, headers, ...rest } = options;

  const send = async (): Promise<Response> => {
    const finalHeaders = new Headers(headers);
    const token = auth ? tokenStore.access : null;
    if (token) finalHeaders.set("Authorization", `Bearer ${token}`);

    let payload: BodyInit | undefined;
    if (body instanceof FormData) {
      payload = body; // let the browser set the multipart boundary
    } else if (body !== undefined) {
      finalHeaders.set("Content-Type", "application/json");
      payload = JSON.stringify(body);
    }

    return fetch(`${API_BASE}${path}`, { ...rest, headers: finalHeaders, body: payload });
  };

  let response = await send();

  if (response.status === 401 && auth && tokenStore.refresh) {
    if (await refreshAccessToken()) {
      response = await send();
    } else {
      notifyExpired();
    }
  }

  if (!response.ok) {
    if (response.status === 401 && auth) notifyExpired();
    throw new ApiError(response.status, await readError(response));
  }

  if (raw) return response as unknown as T;
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function query(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => search.append(key, String(v)));
    else search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

// --------------------------------------------------------------------------- //

export interface DocumentQuery {
  page?: number;
  page_size?: number;
  search?: string;
  status?: string;
  collection_id?: string;
  uploader_id?: string;
  extension?: string;
  tag?: string[];
  sort?: string;
  order?: "asc" | "desc";
}

export interface UserQuery {
  page?: number;
  page_size?: number;
  search?: string;
  role?: string;
  is_active?: boolean;
  sort?: string;
  order?: "asc" | "desc";
}

export const api = {
  // --- auth ---
  login: (email: string, password: string) =>
    request<TokenPair>("/auth/login", {
      method: "POST",
      body: { email, password },
      auth: false,
    }),
  logout: (refresh_token: string) =>
    request<{ detail: string }>("/auth/logout", {
      method: "POST",
      body: { refresh_token },
      auth: false,
    }),
  me: () => request<User>("/auth/me"),
  changePassword: (current_password: string, new_password: string) =>
    request<{ detail: string }>("/auth/change-password", {
      method: "POST",
      body: { current_password, new_password },
    }),

  // --- users ---
  listUsers: (params: UserQuery = {}) => request<Page<User>>(`/users${query(params)}`),
  createUser: (payload: {
    email: string;
    full_name: string;
    role: string;
    is_active?: boolean;
    password?: string;
    must_change_password?: boolean;
  }) => request<UserCreated>("/users", { method: "POST", body: payload }),
  updateUser: (id: string, payload: Record<string, unknown>) =>
    request<User>(`/users/${id}`, { method: "PATCH", body: payload }),
  resetUserPassword: (id: string, payload: { new_password?: string } = {}) =>
    request<UserCreated>(`/users/${id}/reset-password`, {
      method: "POST",
      body: { must_change_password: true, ...payload },
    }),
  deleteUser: (id: string) =>
    request<{ detail: string }>(`/users/${id}`, { method: "DELETE" }),

  // --- collections ---
  listCollections: () => request<Collection[]>("/collections"),
  createCollection: (payload: { name: string; description?: string; color?: string }) =>
    request<Collection>("/collections", { method: "POST", body: payload }),
  updateCollection: (id: string, payload: Record<string, unknown>) =>
    request<Collection>(`/collections/${id}`, { method: "PATCH", body: payload }),
  deleteCollection: (id: string) =>
    request<{ detail: string }>(`/collections/${id}`, { method: "DELETE" }),

  // --- documents ---
  listDocuments: (params: DocumentQuery = {}) =>
    request<Page<DocumentRecord>>(`/documents${query(params)}`),
  getDocument: (id: string) => request<DocumentDetail>(`/documents/${id}`),
  updateDocument: (id: string, payload: Record<string, unknown>) =>
    request<DocumentRecord>(`/documents/${id}`, { method: "PATCH", body: payload }),
  deleteDocument: (id: string) =>
    request<{ detail: string }>(`/documents/${id}`, { method: "DELETE" }),
  bulkDeleteDocuments: (document_ids: string[]) =>
    request<{ detail: string }>("/documents/bulk-delete", {
      method: "POST",
      body: { document_ids },
    }),
  reprocessDocument: (id: string) =>
    request<{ detail: string }>(`/documents/${id}/reprocess`, { method: "POST" }),
  listChunks: (id: string, page = 1, page_size = 10) =>
    request<Page<DocumentChunk>>(`/documents/${id}/chunks${query({ page, page_size })}`),
  similarDocuments: (id: string, limit = 5) =>
    request<SearchHit[]>(`/documents/${id}/similar${query({ limit })}`),
  listTags: () => request<string[]>("/documents/tags"),
  supportedTypes: () => request<Record<string, string>>("/documents/supported-types"),

  uploadDocuments: (
    files: File[],
    meta: { collection_id?: string; tags?: string; description?: string } = {},
  ) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    if (meta.collection_id) form.append("collection_id", meta.collection_id);
    if (meta.tags) form.append("tags", meta.tags);
    if (meta.description) form.append("description", meta.description);
    return request<UploadResponse>("/documents/upload", { method: "POST", body: form });
  },

  /** Downloads go through fetch so the Authorization header is attached. */
  downloadDocument: async (id: string, filename: string) => {
    const response = await request<Response>(`/documents/${id}/download`, { raw: true });
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  // --- search ---
  search: (payload: {
    query: string;
    limit?: number;
    collection_id?: string;
    tags?: string[];
  }) => request<SearchResponse>("/search", { method: "POST", body: payload }),
  ask: (payload: {
    query: string;
    limit?: number;
    collection_id?: string;
    tags?: string[];
  }) => request<AskResponse>("/ask", { method: "POST", body: payload }),
  providers: () => request<ProviderInfo>("/ai/providers"),

  // --- dashboard ---
  stats: () => request<DocumentStats>("/stats"),
  recentDocuments: (limit = 8) =>
    request<DocumentRecord[]>(`/stats/recent-documents${query({ limit })}`),
  storageStats: () => request<{ used_bytes: number; free_bytes: number }>("/stats/storage"),
};
