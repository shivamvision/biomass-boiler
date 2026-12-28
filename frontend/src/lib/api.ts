/**
 * Typed API client.
 *
 * Handles token storage, transparent access-token refresh (single-flight, so a
 * burst of 401s triggers exactly one refresh call), and turns non-2xx replies
 * into a thrown ApiError carrying FastAPI's `detail`.
 */

import type {
  AskResponse,
  BoilerCategory,
  BoilerModel,
  BoilerModelDetail,
  BoilerModelInput,
  CategoryCount,
  Collection,
  CollectionDetail,
  ConversationDetail,
  ConversationMessage,
  Conversation,
  DocumentCategoryItem,
  DocumentChunk,
  DocumentDetail,
  DocumentRecord,
  DocumentStats,
  IndexingState,
  DocumentVersion,
  FaultStats,
  FaultType,
  Issue,
  IssueDetail,
  IssueStats,
  KnowledgeStats,
  Page,
  ProviderInfo,
  QuickSearchResponse,
  RecentlyViewed,
  SearchHit,
  SearchResponse,
  SupportInfo,
  TokenPair,
  UploadResponse,
  User,
  UserCreated,
  AppNotification,
  FavoriteIds,
  Favorites,
  ProfileFields,
  UserBoiler,
  UserBoilerInput,
} from "@/types";

const API_PREFIX = "/api/v1";
const API_BASE = `${import.meta.env.VITE_API_URL ?? ""}${API_PREFIX}`;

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
  /** With collection_id: also documents in every folder beneath it. */
  include_subfolders?: boolean;
  /** Only documents in no folder (the top level). */
  unfiled?: boolean;
  uploader_id?: string;
  extension?: string;
  tag?: string[];
  category?: string;
  boiler_model_id?: string;
  include_general?: boolean;
  sort?: string;
  order?: "asc" | "desc";
}

export interface BoilerModelQuery {
  page?: number;
  page_size?: number;
  search?: string;
  fuel_type?: string;
  category_id?: string;
  is_active?: boolean;
  sort?: string;
  order?: "asc" | "desc";
}

export interface FaultStatsQuery {
  /** Only cases raised in this window; omit for all time. */
  days?: number;
  boiler_model_id?: string;
  limit?: number;
}

export interface IssueQuery {
  page?: number;
  page_size?: number;
  search?: string;
  status?: string[];
  priority?: string;
  boiler_model_id?: string;
  fault_type_id?: string;
  reported_by_id?: string;
  mine?: boolean;
  sort?: string;
  order?: "asc" | "desc";
}

export interface ConversationQuery {
  page?: number;
  page_size?: number;
  search?: string;
  issue_id?: string;
  all_users?: boolean;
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
  updateMe: (
    payload: Partial<ProfileFields> & {
      full_name?: string;
      language?: string;
      notify_case_updates?: boolean;
      notify_new_cases?: boolean;
    },
  ) => request<User>("/auth/me", { method: "PATCH", body: payload }),

  // --- the signed-in user's own things (technician panel) ---
  listNotifications: (params: { page?: number; page_size?: number; unread_only?: boolean } = {}) =>
    request<Page<AppNotification>>(`/notifications${query(params)}`),
  unreadCount: () => request<{ unread: number }>("/notifications/unread-count"),
  markNotificationRead: (id: string) =>
    request<AppNotification>(`/notifications/${id}/read`, { method: "POST" }),
  markAllNotificationsRead: () =>
    request<{ detail: string }>("/notifications/read-all", { method: "POST" }),
  favorites: () => request<Favorites>("/me/favorites"),
  favoriteIds: () => request<FavoriteIds>("/me/favorites/ids"),
  setDocumentFavorite: (id: string, favorite: boolean) =>
    request<{ detail: string }>(`/me/favorites/documents/${id}`, {
      method: favorite ? "PUT" : "DELETE",
    }),
  setModelFavorite: (id: string, favorite: boolean) =>
    request<{ detail: string }>(`/me/favorites/boiler-models/${id}`, {
      method: favorite ? "PUT" : "DELETE",
    }),
  myBoilers: () => request<UserBoiler[]>("/me/boilers"),
  addBoiler: (payload: UserBoilerInput) =>
    request<UserBoiler>("/me/boilers", { method: "POST", body: payload }),
  updateBoiler: (id: string, payload: UserBoilerInput) =>
    request<UserBoiler>(`/me/boilers/${id}`, { method: "PATCH", body: payload }),
  removeBoiler: (id: string) =>
    request<{ detail: string }>(`/me/boilers/${id}`, { method: "DELETE" }),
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

  // --- collections (folders) ---
  /** The whole folder tree as a flat list; build the hierarchy from parent_id. */
  listCollections: () => request<Collection[]>("/collections"),
  getCollection: (id: string) => request<CollectionDetail>(`/collections/${id}`),
  createCollection: (payload: {
    name: string;
    description?: string | null;
    color?: string;
    parent_id?: string | null;
  }) => request<Collection>("/collections", { method: "POST", body: payload }),
  /** Rename or recolour; pass parent_id (null for the top level) to move the folder. */
  updateCollection: (
    id: string,
    payload: { name?: string; description?: string | null; color?: string; parent_id?: string | null },
  ) => request<Collection>(`/collections/${id}`, { method: "PATCH", body: payload }),
  /** Documents and subfolders inside move up to the parent; nothing is destroyed. */
  deleteCollection: (id: string) =>
    request<{ detail: string }>(`/collections/${id}`, { method: "DELETE" }),
  /** Files documents into a folder; null puts them back at the top level. */
  moveDocuments: (document_ids: string[], collection_id: string | null) =>
    request<{ detail: string }>("/documents/move", {
      method: "POST",
      body: { document_ids, collection_id },
    }),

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
  bulkReprocessDocuments: (document_ids: string[]) =>
    request<{ detail: string }>("/documents/bulk-reprocess", {
      method: "POST",
      body: { document_ids },
    }),
  /** Requeue every failed document, library-wide or beneath one folder (admin). */
  reindexFailedDocuments: (params: { collection_id?: string } = {}) =>
    request<{ detail: string }>(`/documents/reindex-failed${query(params)}`, { method: "POST" }),
  /** Documents per indexing state (library-wide or beneath one folder) and whether indexing is stopped. */
  documentStatusCounts: (params: { collection_id?: string; include_subfolders?: boolean } = {}) =>
    request<IndexingState>(`/documents/status-counts${query(params)}`),
  pauseIndexing: () =>
    request<IndexingState>("/documents/indexing/pause", { method: "POST" }),
  resumeIndexing: () =>
    request<IndexingState>("/documents/indexing/resume", { method: "POST" }),
  listChunks: (id: string, page = 1, page_size = 10) =>
    request<Page<DocumentChunk>>(`/documents/${id}/chunks${query({ page, page_size })}`),
  similarDocuments: (id: string, limit = 5) =>
    request<SearchHit[]>(`/documents/${id}/similar${query({ limit })}`),
  listTags: () => request<string[]>("/documents/tags"),
  supportedTypes: () => request<Record<string, string>>("/documents/supported-types"),
  documentCategories: (params: { ready_only?: boolean; boiler_model_id?: string } = {}) =>
    request<CategoryCount[]>(`/documents/categories${query(params)}`),
  recentlyViewed: (limit = 10) =>
    request<RecentlyViewed[]>(`/documents/recently-viewed${query({ limit })}`),
  recordView: (id: string) =>
    request<{ detail: string }>(`/documents/${id}/view`, { method: "POST" }),
  /** Requeues every indexable document; used by AI Knowledge Management. */
  reindexAllDocuments: () =>
    request<{ detail: string }>("/documents/reindex-all", { method: "POST" }),

  // --- document versions ---
  listDocumentVersions: (id: string) =>
    request<DocumentVersion[]>(`/documents/${id}/versions`),
  uploadDocumentVersion: (id: string, file: File, note?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (note?.trim()) form.append("note", note.trim());
    return request<DocumentDetail>(`/documents/${id}/versions`, {
      method: "POST",
      body: form,
    });
  },
  downloadDocumentVersion: async (id: string, versionId: string, filename: string) => {
    const response = await request<Response>(`/documents/${id}/versions/${versionId}/download`, {
      raw: true,
    });
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  // --- admin-managed lists ---
  listDocumentCategories: () => request<DocumentCategoryItem[]>("/document-categories"),
  createDocumentCategory: (payload: {
    name: string;
    slug?: string;
    description?: string | null;
    icon?: string | null;
    color?: string | null;
    position?: number;
  }) => request<DocumentCategoryItem>("/document-categories", { method: "POST", body: payload }),
  updateDocumentCategory: (id: string, payload: Record<string, unknown>) =>
    request<DocumentCategoryItem>(`/document-categories/${id}`, {
      method: "PATCH",
      body: payload,
    }),
  deleteDocumentCategory: (id: string) =>
    request<{ detail: string }>(`/document-categories/${id}`, { method: "DELETE" }),

  listFaultTypes: (params: { include_inactive?: boolean } = {}) =>
    request<FaultType[]>(`/fault-types${query(params)}`),
  createFaultType: (payload: {
    name: string;
    slug?: string;
    description?: string | null;
    position?: number;
    is_active?: boolean;
  }) => request<FaultType>("/fault-types", { method: "POST", body: payload }),
  updateFaultType: (id: string, payload: Record<string, unknown>) =>
    request<FaultType>(`/fault-types/${id}`, { method: "PATCH", body: payload }),
  deleteFaultType: (id: string) =>
    request<{ detail: string }>(`/fault-types/${id}`, { method: "DELETE" }),

  listBoilerCategories: () => request<BoilerCategory[]>("/boiler-categories"),
  createBoilerCategory: (payload: {
    name: string;
    slug?: string;
    description?: string | null;
    icon?: string | null;
    position?: number;
  }) => request<BoilerCategory>("/boiler-categories", { method: "POST", body: payload }),
  updateBoilerCategory: (id: string, payload: Record<string, unknown>) =>
    request<BoilerCategory>(`/boiler-categories/${id}`, { method: "PATCH", body: payload }),
  deleteBoilerCategory: (id: string) =>
    request<{ detail: string }>(`/boiler-categories/${id}`, { method: "DELETE" }),

  uploadDocuments: (
    files: File[],
    meta: {
      collection_id?: string;
      tags?: string;
      description?: string;
      category?: string;
      boiler_model_ids?: string[];
    } = {},
  ) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    if (meta.collection_id) form.append("collection_id", meta.collection_id);
    if (meta.tags) form.append("tags", meta.tags);
    if (meta.description) form.append("description", meta.description);
    if (meta.category) form.append("category", meta.category);
    if (meta.boiler_model_ids?.length) {
      form.append("boiler_model_ids", meta.boiler_model_ids.join(","));
    }
    return request<UploadResponse>("/documents/upload", { method: "POST", body: form });
  },

  /** Fetches a stored file with the Authorization header attached. */
  fetchDocumentBlob: async (id: string) => {
    const response = await request<Response>(`/documents/${id}/download`, { raw: true });
    return response.blob();
  },

  /**
   * Fetches an authenticated image the API hands out as a path, such as a
   * document's `thumbnail_url` or a boiler model's `image_url`.
   */
  fetchApiBlob: async (apiPath: string) => {
    const path = apiPath.startsWith(API_PREFIX) ? apiPath.slice(API_PREFIX.length) : apiPath;
    const response = await request<Response>(path, { raw: true });
    return response.blob();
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
  quickSearch: (q: string, limit = 5) =>
    request<QuickSearchResponse>(`/search/quick${query({ q, limit })}`),

  // --- boiler models ---
  listBoilerModels: (params: BoilerModelQuery = {}) =>
    request<Page<BoilerModel>>(`/boiler-models${query(params)}`),
  getBoilerModel: (id: string) => request<BoilerModelDetail>(`/boiler-models/${id}`),
  listFuelTypes: () => request<string[]>("/boiler-models/fuel-types"),
  createBoilerModel: (payload: BoilerModelInput) =>
    request<BoilerModel>("/boiler-models", { method: "POST", body: payload }),
  updateBoilerModel: (id: string, payload: Partial<BoilerModelInput>) =>
    request<BoilerModel>(`/boiler-models/${id}`, { method: "PATCH", body: payload }),
  deleteBoilerModel: (id: string) =>
    request<{ detail: string }>(`/boiler-models/${id}`, { method: "DELETE" }),
  uploadBoilerModelImage: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<BoilerModel>(`/boiler-models/${id}/image`, { method: "PUT", body: form });
  },
  deleteBoilerModelImage: (id: string) =>
    request<BoilerModel>(`/boiler-models/${id}/image`, { method: "DELETE" }),

  // --- help & support ---
  getSupport: () => request<SupportInfo>("/support"),
  updateSupport: (payload: SupportInfo) =>
    request<SupportInfo>("/support", { method: "PUT", body: payload }),

  // --- issues ---
  listIssues: (params: IssueQuery = {}) => request<Page<Issue>>(`/issues${query(params)}`),
  getIssue: (id: string) => request<IssueDetail>(`/issues/${id}`),
  createIssue: (payload: {
    title: string;
    description: string;
    priority?: string;
    boiler_model_id?: string | null;
    fault_type_id?: string | null;
    serial_number?: string | null;
    site_name?: string | null;
    assistance_method?: string | null;
    conversation_ids?: string[];
    document_ids?: string[];
  }) => request<IssueDetail>("/issues", { method: "POST", body: payload }),
  updateIssue: (id: string, payload: Record<string, unknown>) =>
    request<IssueDetail>(`/issues/${id}`, { method: "PATCH", body: payload }),
  deleteIssue: (id: string) =>
    request<{ detail: string }>(`/issues/${id}`, { method: "DELETE" }),
  bulkDeleteIssues: (issue_ids: string[]) =>
    request<{ detail: string }>("/issues/bulk-delete", { method: "POST", body: { issue_ids } }),
  linkIssueDocument: (id: string, document_id: string) =>
    request<IssueDetail>(`/issues/${id}/documents`, {
      method: "POST",
      body: { document_id },
    }),
  unlinkIssueDocument: (id: string, documentId: string) =>
    request<IssueDetail>(`/issues/${id}/documents/${documentId}`, { method: "DELETE" }),

  // --- conversations ---
  listConversations: (params: ConversationQuery = {}) =>
    request<Page<Conversation>>(`/conversations${query(params)}`),
  getConversation: (id: string) => request<ConversationDetail>(`/conversations/${id}`),
  createConversation: (body: { title?: string; boiler_model_id?: string; issue_id?: string }) =>
    request<ConversationDetail>("/conversations", { method: "POST", body }),
  updateConversation: (id: string, body: { title?: string; issue_id?: string | null }) =>
    request<Conversation>(`/conversations/${id}`, { method: "PATCH", body }),
  sendMessage: (id: string, content: string) =>
    request<{ user_message: ConversationMessage; assistant_message: ConversationMessage }>(
      `/conversations/${id}/messages`,
      { method: "POST", body: { content } },
    ),
  deleteConversation: (id: string) =>
    request<{ detail: string }>(`/conversations/${id}`, { method: "DELETE" }),

  // --- dashboard ---
  stats: () => request<DocumentStats>("/stats"),
  issueStats: () => request<IssueStats>("/stats/issues"),
  faultStats: (params: FaultStatsQuery = {}) =>
    request<FaultStats>(`/stats/faults${query(params)}`),
  knowledgeStats: () => request<KnowledgeStats>("/stats/knowledge"),
  recentDocuments: (limit = 8) =>
    request<DocumentRecord[]>(`/stats/recent-documents${query({ limit })}`),
  storageStats: () => request<{ used_bytes: number; free_bytes: number }>("/stats/storage"),
};
