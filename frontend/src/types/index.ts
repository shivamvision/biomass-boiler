export type UserRole = "admin" | "user";

export type DocumentStatus = "pending" | "processing" | "ready" | "failed";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserCreated {
  user: User;
  temporary_password: string | null;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface Collection {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  created_at: string;
  document_count: number;
}

export interface UploaderBrief {
  id: string;
  full_name: string;
  email: string;
}

export interface CollectionBrief {
  id: string;
  name: string;
  color: string;
}

export interface DocumentRecord {
  id: string;
  title: string;
  description: string | null;
  tags: string[];
  original_filename: string;
  content_type: string;
  extension: string;
  size_bytes: number;
  status: DocumentStatus;
  error_message: string | null;
  page_count: number | null;
  char_count: number;
  chunk_count: number;
  embedding_model: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
  uploader: UploaderBrief | null;
  collection: CollectionBrief | null;
}

export interface DocumentDetail extends DocumentRecord {
  checksum_sha256: string;
  doc_metadata: Record<string, unknown>;
  text_preview: string | null;
}

export interface DocumentChunk {
  id: string;
  chunk_index: number;
  content: string;
  page_number: number | null;
  token_estimate: number;
}

export interface UploadResult {
  filename: string;
  ok: boolean;
  document: DocumentRecord | null;
  error: string | null;
}

export interface UploadResponse {
  uploaded: number;
  failed: number;
  results: UploadResult[];
}

export interface SearchHit {
  chunk_id: string;
  document_id: string;
  document_title: string;
  original_filename: string;
  chunk_index: number;
  page_number: number | null;
  content: string;
  score: number;
}

export interface SearchResponse {
  query: string;
  hits: SearchHit[];
  took_ms: number;
}

export interface AskResponse {
  query: string;
  answer: string;
  provider: string;
  model: string;
  sources: SearchHit[];
}

export interface DocumentStats {
  total_documents: number;
  total_chunks: number;
  total_size_bytes: number;
  by_status: Record<string, number>;
  by_extension: Record<string, number>;
  total_users: number;
  active_users: number;
}

export interface ProviderInfo {
  profile: string;
  embedding_provider: string;
  embedding_model: string;
  embedding_dim: string;
  chat_provider: string;
  chat_model: string;
}
