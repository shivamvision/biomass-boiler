export type UserRole = "admin" | "user";

export type DocumentStatus = "pending" | "processing" | "ready" | "failed";

export type DocumentCategory =
  | "installation"
  | "operation"
  | "troubleshooting"
  | "maintenance"
  | "user_manual"
  | "service_manual"
  | "wiring_diagram"
  | "image"
  | "other";

export type BoilerFeature =
  | "high_efficiency"
  | "automatic_operation"
  | "low_emissions"
  | "condensing_technology"
  | "compact_design"
  | "remote_monitoring"
  | "multi_fuel"
  | "quiet_operation";

export type IssueStatus = "open" | "in_progress" | "resolved" | "closed";
export type IssuePriority = "low" | "medium" | "high" | "critical";
export type AssistanceMethod = "ai_assistant" | "documentation";
export type MessageRole = "user" | "assistant";

/** Contact details and address a user maintains from the mobile app. */
export interface ProfileFields {
  phone: string | null;
  company: string | null;
  job_title: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postal_code: string | null;
  region: string | null;
  country: string | null;
}

export interface User extends ProfileFields {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  language: string;
  notify_case_updates: boolean;
  notify_new_cases: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportInfo {
  company_name: string;
  phone: string | null;
  whatsapp: string | null;
  emergency_phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  hours: string | null;
  message: string | null;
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

export interface BoilerModelBrief {
  id: string;
  name: string;
  model_number: string | null;
}

export interface DocumentRecord {
  id: string;
  title: string;
  description: string | null;
  tags: string[];
  category: DocumentCategory;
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
  /** API path (e.g. /api/v1/documents/{id}/thumbnail?v=…); needs the auth header. */
  thumbnail_url: string | null;
  created_at: string;
  updated_at: string;
  uploader: UploaderBrief | null;
  collection: CollectionBrief | null;
  boiler_models: BoilerModelBrief[];
}

export interface CategoryCount {
  value: DocumentCategory;
  label: string;
  count: number;
}

export interface RecentlyViewed {
  viewed_at: string;
  view_count: number;
  document: DocumentRecord;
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

export interface SpecificationRow {
  label: string;
  value: string;
}

export interface BoilerModelInput {
  name: string;
  manufacturer: string | null;
  model_number: string | null;
  series: string | null;
  fuel_type: string | null;
  output_min_kw: number | null;
  output_max_kw: number | null;
  description: string | null;
  features: BoilerFeature[];
  specifications: SpecificationRow[];
  is_active: boolean;
}

export interface BoilerModel extends BoilerModelInput {
  id: string;
  slug: string;
  /** API path of the product photo; needs the auth header. */
  image_url: string | null;
  created_at: string;
  updated_at: string;
  document_count: number;
}

export interface BoilerModelDetail extends BoilerModel {
  categories: CategoryCount[];
  open_issue_count: number;
}

export interface QuickSearchResponse {
  query: string;
  boiler_models: BoilerModel[];
  documents: DocumentRecord[];
  issues: Issue[];
}

export interface Issue {
  id: string;
  number: number;
  reference: string;
  title: string;
  description: string;
  status: IssueStatus;
  priority: IssuePriority;
  assistance_method: AssistanceMethod | null;
  serial_number: string | null;
  site_name: string | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  boiler_model: BoilerModelBrief | null;
  reporter: UploaderBrief | null;
}

export interface ConversationBrief {
  id: string;
  title: string;
  last_message_at: string | null;
  created_at: string;
}

export interface IssueDetail extends Issue {
  documents: DocumentRecord[];
  conversations: ConversationBrief[];
}

export interface IssueStats {
  total: number;
  open_total: number;
  by_status: Record<string, number>;
  by_priority: Record<string, number>;
}

export interface ConversationMessage {
  id: string;
  role: MessageRole;
  content: string;
  sources: SearchHit[];
  provider: string | null;
  model: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  issue_id: string | null;
  boiler_model: BoilerModelBrief | null;
  issue: { id: string; reference: string; title: string; status: IssueStatus } | null;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message_preview: string | null;
}

export interface ConversationDetail extends Conversation {
  messages: ConversationMessage[];
}

export interface ProviderInfo {
  profile: string;
  embedding_provider: string;
  embedding_model: string;
  embedding_dim: string;
  chat_provider: string;
  chat_model: string;
}
