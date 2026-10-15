/** Mirrors the FastAPI schemas in backend/app/schemas. */

export type UserRole = 'admin' | 'user';
export type Language = 'en' | 'it';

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
  language: Language;
  notify_case_updates: boolean;
  notify_new_cases: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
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

export type DocumentStatus = 'pending' | 'processing' | 'ready' | 'failed';

/**
 * A category slug. Administrators create, rename and reorder categories, so this
 * is deliberately not a union. The defaults shipped by the server are
 * `installation`, `operation`, `troubleshooting`, `maintenance`, `user_manual`,
 * `service_manual`, `technical_manual`, `service_bulletin`, `wiring_diagram`,
 * `parts_image`, `image` and `other`; look up presentation with
 * `useCategories().meta(slug)`.
 */
export type DocumentCategory = string;

export interface BoilerModelBrief {
  id: string;
  name: string;
  model_number: string | null;
}

/** A row of the admin-managed document category list (GET /document-categories). */
export interface DocumentCategoryRecord {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  position: number;
  is_system: boolean;
  created_at: string;
  updated_at: string;
  document_count: number;
}

export interface BoilerCategoryBrief {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
}

export interface BoilerCategory extends BoilerCategoryBrief {
  description: string | null;
  position: number;
  created_at: string;
  updated_at: string;
  model_count: number;
}

export interface FaultTypeBrief {
  id: string;
  slug: string;
  name: string;
}

export interface FaultType extends FaultTypeBrief {
  description: string | null;
  position: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  issue_count: number;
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
  /** API path (starts with /api/v1); load with the auth header. */
  thumbnail_url: string | null;
  /** Bumped each time a new file replaces this one. */
  version: number;
  created_at: string;
  updated_at: string;
  uploader: { id: string; full_name: string; email: string } | null;
  collection: { id: string; name: string; color: string } | null;
  boiler_models: BoilerModelBrief[];
}

export interface DocumentDetail extends DocumentRecord {
  checksum_sha256: string;
  doc_metadata: Record<string, unknown>;
  text_preview: string | null;
}

export interface CategoryCount {
  value: DocumentCategory;
  /** The administrator's wording; shown as-is, not translated. */
  label: string;
  count: number;
  /** Ionicons name chosen by the administrator. */
  icon: string | null;
  /** Theme colour token: primary, teal, danger, purple, info, warning, slate. */
  color: string | null;
  position: number;
}

export interface RecentlyViewed {
  viewed_at: string;
  view_count: number;
  document: DocumentRecord;
}

export type BoilerFeature =
  | 'high_efficiency'
  | 'automatic_operation'
  | 'low_emissions'
  | 'condensing_technology'
  | 'compact_design'
  | 'remote_monitoring'
  | 'multi_fuel'
  | 'quiet_operation';

export interface SpecificationRow {
  label: string;
  value: string;
}

export interface BoilerModel {
  id: string;
  name: string;
  slug: string;
  manufacturer: string | null;
  model_number: string | null;
  series: string | null;
  fuel_type: string | null;
  output_min_kw: number | null;
  output_max_kw: number | null;
  description: string | null;
  features: BoilerFeature[];
  specifications: SpecificationRow[];
  category: BoilerCategoryBrief | null;
  /** API path (starts with /api/v1); load with the auth header. */
  image_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  document_count: number;
}

export interface BoilerModelDetail extends BoilerModel {
  categories: CategoryCount[];
  open_issue_count: number;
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

export type IssueStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type IssuePriority = 'low' | 'medium' | 'high' | 'critical';
export type AssistanceMethod = 'ai_assistant' | 'documentation';

export interface Issue {
  id: string;
  number: number;
  /** HS-2026-00042 */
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
  fault_type: FaultTypeBrief | null;
  reporter: { id: string; full_name: string; email: string } | null;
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

export interface QuickSearchResponse {
  query: string;
  boiler_models: BoilerModel[];
  documents: DocumentRecord[];
  issues: Issue[];
}

export type MessageRole = 'user' | 'assistant';

export interface ChatMessage {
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
  messages: ChatMessage[];
}

export interface MessageExchange {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

export interface AppNotification {
  id: string;
  kind: 'issue_created' | 'issue_status_changed' | 'issue_priority_changed' | string;
  title: string;
  body: string;
  issue_id: string | null;
  read: boolean;
  created_at: string;
}

export interface FavoriteIds {
  document_ids: string[];
  boiler_model_ids: string[];
}

export interface Favorites {
  documents: DocumentRecord[];
  boiler_models: BoilerModel[];
}

export interface UserBoiler {
  id: string;
  nickname: string | null;
  serial_number: string | null;
  site_name: string | null;
  site_address: string | null;
  installed_on: string | null;
  notes: string | null;
  boiler_model: BoilerModel | null;
  created_at: string;
  updated_at: string;
}

export interface UserBoilerInput {
  boiler_model_id?: string | null;
  nickname?: string | null;
  serial_number?: string | null;
  site_name?: string | null;
  site_address?: string | null;
  installed_on?: string | null;
  notes?: string | null;
}

export interface SupportInfo {
  company_name: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  hours: string | null;
  message: string | null;
  emergency_phone: string | null;
}
