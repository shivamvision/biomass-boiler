/**
 * Typed API client for the FastAPI backend.
 *
 * Same contract as the admin panel's client (frontend/src/lib/api.ts): tokens
 * are refreshed single-flight on a 401, and non-2xx replies throw ApiError with
 * FastAPI's `detail`. Differences for mobile: tokens live in SecureStore, and a
 * network failure throws ApiError with status 0 so screens can say "offline"
 * instead of signing the engineer out.
 */

import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

import type {
  AppNotification,
  BoilerCategory,
  BoilerModel,
  BoilerModelDetail,
  CategoryCount,
  Conversation,
  ConversationDetail,
  DocumentCategory,
  DocumentCategoryRecord,
  DocumentDetail,
  DocumentRecord,
  FaultType,
  FavoriteIds,
  Favorites,
  Issue,
  IssueDetail,
  IssuePriority,
  IssueStats,
  IssueStatus,
  Language,
  MessageExchange,
  Page,
  ProfileFields,
  QuickSearchResponse,
  RecentlyViewed,
  SupportInfo,
  TokenPair,
  User,
  UserBoiler,
  UserBoilerInput,
} from '@/types';

/**
 * EXPO_PUBLIC_API_URL wins. In development without it, assume the API runs on
 * the same machine as the Expo dev server, which is the address the phone
 * already reaches Metro on (start the API with `python run.py --host 0.0.0.0`).
 */
function resolveApiOrigin(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host || '127.0.0.1'}:8000`;
}

export const API_ORIGIN = resolveApiOrigin();
const API_BASE = `${API_ORIGIN}/api/v1`;

const ACCESS_KEY = 'bb.access_token';
const REFRESH_KEY = 'bb.refresh_token';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetwork() {
    return this.status === 0;
  }
}

export function errorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

// SecureStore is async; keep a memory copy so every request doesn't hit the keychain.
let accessToken: string | null = null;
let refreshToken: string | null = null;

export const tokenStore = {
  async load() {
    [accessToken, refreshToken] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_KEY),
      SecureStore.getItemAsync(REFRESH_KEY),
    ]);
    return { access: accessToken, refresh: refreshToken };
  },
  get access() {
    return accessToken;
  },
  get refresh() {
    return refreshToken;
  },
  async set(access: string, refresh: string) {
    accessToken = access;
    refreshToken = refresh;
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_KEY, access),
      SecureStore.setItemAsync(REFRESH_KEY, refresh),
    ]);
  },
  async clear() {
    accessToken = null;
    refreshToken = null;
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_KEY),
      SecureStore.deleteItemAsync(REFRESH_KEY),
    ]);
  },
};

let onAuthExpired: (() => void) | null = null;

/** The auth context registers here so a dead refresh token drops to login. */
export function setAuthExpiredHandler(handler: (() => void) | null) {
  onAuthExpired = handler;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    const detail = body?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail.length) {
      return detail
        .map((e: { loc?: unknown[]; msg?: string }) => {
          const field = Array.isArray(e.loc) ? e.loc.slice(1).join('.') : '';
          return field ? `${field}: ${e.msg}` : e.msg;
        })
        .join('; ');
    }
  } catch {
    /* fall through */
  }
  return `Request failed (${response.status})`;
}

async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection.");
  }
}

let refreshInFlight: Promise<boolean> | null = null;

export function refreshAccessToken(): Promise<boolean> {
  const refresh_token = tokenStore.refresh;
  if (!refresh_token) return Promise.resolve(false);

  refreshInFlight ??= (async () => {
    try {
      const response = await safeFetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token }),
      });
      if (!response.ok) return false;
      const data = (await response.json()) as { access_token: string; refresh_token: string };
      await tokenStore.set(data.access_token, data.refresh_token);
      return true;
    } finally {
      queueMicrotask(() => {
        refreshInFlight = null;
      });
    }
  })();

  return refreshInFlight;
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  auth?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, auth = true, headers, ...rest } = options;

  const send = () => {
    const finalHeaders = new Headers(headers);
    finalHeaders.set('Accept', 'application/json');
    if (auth && tokenStore.access) finalHeaders.set('Authorization', `Bearer ${tokenStore.access}`);
    let payload: BodyInit | undefined;
    if (body !== undefined) {
      finalHeaders.set('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    return safeFetch(`${API_BASE}${path}`, { ...rest, headers: finalHeaders, body: payload });
  };

  let response = await send();

  if (response.status === 401 && auth && tokenStore.refresh) {
    // A network error while refreshing propagates as "offline", not "signed out".
    if (await refreshAccessToken()) {
      response = await send();
    } else {
      onAuthExpired?.();
    }
  }

  if (!response.ok) {
    if (response.status === 401 && auth) onAuthExpired?.();
    throw new ApiError(response.status, await readError(response));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function query(params: object): string {
  const search: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) search.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return search.length ? `?${search.join('&')}` : '';
}

/** Absolute URL for a document's file, for downloads that attach headers themselves. */
export function documentFileUrl(id: string) {
  return `${API_BASE}/documents/${id}/download`;
}

/**
 * expo-image source for an API image path (thumbnail_url / image_url), with the
 * bearer token attached. Returns undefined for a missing path so callers can
 * fall back to a placeholder.
 */
export function apiImageSource(path: string | null | undefined) {
  if (!path) return undefined;
  return {
    uri: `${API_ORIGIN}${path}`,
    headers: tokenStore.access ? { Authorization: `Bearer ${tokenStore.access}` } : undefined,
    // Paths carry a ?v= version, so the URL alone is a safe cache key.
    cacheKey: path,
  };
}

export interface DocumentQuery {
  page?: number;
  page_size?: number;
  search?: string;
  category?: DocumentCategory;
  boiler_model_id?: string;
  include_general?: boolean;
  sort?: 'created_at' | 'updated_at' | 'title' | 'popular';
  order?: 'asc' | 'desc';
}

export interface IssueQuery {
  page?: number;
  page_size?: number;
  search?: string;
  status?: IssueStatus[];
  boiler_model_id?: string;
}

export const api = {
  // --- auth ---
  login: (email: string, password: string) =>
    request<TokenPair>('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  logout: (refresh_token: string) =>
    request<{ detail: string }>('/auth/logout', {
      method: 'POST',
      body: { refresh_token },
      auth: false,
    }),
  me: () => request<User>('/auth/me'),
  updateMe: (
    payload: Partial<ProfileFields> & {
      full_name?: string;
      language?: Language;
      notify_case_updates?: boolean;
      notify_new_cases?: boolean;
    },
  ) => request<User>('/auth/me', { method: 'PATCH', body: payload }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ detail: string }>('/auth/change-password', {
      method: 'POST',
      body: { current_password, new_password },
    }),
  forgotPassword: (email: string, language?: Language) =>
    request<{ detail: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email, language },
      auth: false,
    }),
  resetPassword: (email: string, code: string, new_password: string) =>
    request<{ detail: string }>('/auth/reset-password', {
      method: 'POST',
      body: { email, code, new_password },
      auth: false,
    }),

  // --- support ---
  support: () => request<SupportInfo>('/support', { auth: false }),

  // --- notifications ---
  listNotifications: (params: { page?: number; page_size?: number; unread_only?: boolean } = {}) =>
    request<Page<AppNotification>>(`/notifications${query(params)}`),
  unreadCount: () => request<{ unread: number }>('/notifications/unread-count'),
  markNotificationRead: (id: string) =>
    request<AppNotification>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<{ detail: string }>('/notifications/read-all', { method: 'POST' }),

  // --- favorites ---
  favorites: () => request<Favorites>('/me/favorites'),
  favoriteIds: () => request<FavoriteIds>('/me/favorites/ids'),
  setDocumentFavorite: (id: string, favorite: boolean) =>
    request<{ detail: string }>(`/me/favorites/documents/${id}`, { method: favorite ? 'PUT' : 'DELETE' }),
  setModelFavorite: (id: string, favorite: boolean) =>
    request<{ detail: string }>(`/me/favorites/boiler-models/${id}`, {
      method: favorite ? 'PUT' : 'DELETE',
    }),

  // --- registered boilers ---
  myBoilers: () => request<UserBoiler[]>('/me/boilers'),
  addBoiler: (payload: UserBoilerInput) =>
    request<UserBoiler>('/me/boilers', { method: 'POST', body: payload }),
  updateBoiler: (id: string, payload: UserBoilerInput) =>
    request<UserBoiler>(`/me/boilers/${id}`, { method: 'PATCH', body: payload }),
  removeBoiler: (id: string) =>
    request<{ detail: string }>(`/me/boilers/${id}`, { method: 'DELETE' }),

  // --- admin-managed lists ---
  /** Every category, including empty ones. `categories()` is usually the one you want. */
  documentCategories: () => request<DocumentCategoryRecord[]>('/document-categories'),
  faultTypes: () => request<FaultType[]>('/fault-types'),
  boilerCategories: () => request<BoilerCategory[]>('/boiler-categories'),

  // --- boiler models ---
  listBoilerModels: (params: {
    page?: number;
    page_size?: number;
    search?: string;
    fuel_type?: string;
    category_id?: string;
    sort?: 'name' | 'created_at' | 'model_number' | 'manufacturer';
    order?: 'asc' | 'desc';
  }) =>
    request<Page<BoilerModel>>(`/boiler-models${query(params)}`),
  getBoilerModel: (id: string) => request<BoilerModelDetail>(`/boiler-models/${id}`),
  fuelTypes: () => request<string[]>('/boiler-models/fuel-types'),

  // --- documents ---
  listDocuments: (params: DocumentQuery) =>
    request<Page<DocumentRecord>>(`/documents${query({ ...params, status: 'ready' })}`),
  getDocument: (id: string) => request<DocumentDetail>(`/documents/${id}`),
  categories: (boiler_model_id?: string) =>
    request<CategoryCount[]>(`/documents/categories${query({ boiler_model_id })}`),
  recentlyViewed: (limit = 10) =>
    request<RecentlyViewed[]>(`/documents/recently-viewed${query({ limit })}`),
  recordView: (id: string) =>
    request<{ detail: string }>(`/documents/${id}/view`, { method: 'POST' }),
  quickSearch: (q: string, limit = 6) =>
    request<QuickSearchResponse>(`/search/quick${query({ q, limit })}`),

  // --- issues ---
  listIssues: (params: IssueQuery) => request<Page<Issue>>(`/issues${query(params)}`),
  getIssue: (id: string) => request<IssueDetail>(`/issues/${id}`),
  createIssue: (payload: {
    title: string;
    description: string;
    priority: IssuePriority;
    boiler_model_id?: string | null;
    fault_type_id?: string | null;
    serial_number?: string | null;
    site_name?: string | null;
    /** A diagnosis done before logging the case: attach what was used. */
    conversation_ids?: string[];
    document_ids?: string[];
  }) => request<IssueDetail>('/issues', { method: 'POST', body: payload }),
  updateIssue: (
    id: string,
    payload: Partial<
      Pick<Issue, 'status' | 'priority' | 'resolution_notes' | 'title' | 'description' | 'assistance_method'>
    > & { fault_type_id?: string | null },
  ) => request<IssueDetail>(`/issues/${id}`, { method: 'PATCH', body: payload }),
  linkIssueDocument: (id: string, document_id: string) =>
    request<IssueDetail>(`/issues/${id}/documents`, { method: 'POST', body: { document_id } }),
  issueStats: () => request<IssueStats>('/stats/issues'),

  // --- AI assistant ---
  listConversations: (params: { page?: number; page_size?: number; search?: string; issue_id?: string }) =>
    request<Page<Conversation>>(`/conversations${query(params)}`),
  getConversation: (id: string) => request<ConversationDetail>(`/conversations/${id}`),
  createConversation: (payload: { title?: string; issue_id?: string; boiler_model_id?: string }) =>
    request<ConversationDetail>('/conversations', { method: 'POST', body: payload }),
  renameConversation: (id: string, title: string) =>
    request<Conversation>(`/conversations/${id}`, { method: 'PATCH', body: { title } }),
  linkConversationToIssue: (id: string, issue_id: string | null) =>
    request<Conversation>(`/conversations/${id}`, { method: 'PATCH', body: { issue_id } }),
  deleteConversation: (id: string) =>
    request<{ detail: string }>(`/conversations/${id}`, { method: 'DELETE' }),
  sendMessage: (id: string, content: string) =>
    request<MessageExchange>(`/conversations/${id}/messages`, {
      method: 'POST',
      body: { content },
    }),
};
