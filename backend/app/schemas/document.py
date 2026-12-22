import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.document import DocumentStatus

# A category is the `slug` of a row in `document_categories` (admin-managed).
DocumentCategory = str


# --------------------------------------------------------------------------- #
# Collections
# --------------------------------------------------------------------------- #
class CollectionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    color: str = "slate"
    # The folder to create this one inside; omit for a top-level folder.
    parent_id: uuid.UUID | None = None


class CollectionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    color: str | None = None
    # Send explicitly (null = move to the top level) to move the folder.
    parent_id: uuid.UUID | None = None


class CollectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    description: str | None
    color: str
    parent_id: uuid.UUID | None = None
    created_at: datetime
    # Documents directly in this folder.
    document_count: int = 0
    # Documents in this folder and every folder beneath it.
    total_document_count: int = 0
    child_count: int = 0


class CollectionBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    color: str


class CollectionDetail(CollectionRead):
    """A folder with its breadcrumb trail (root first) and direct subfolders."""

    ancestors: list[CollectionBrief] = []
    children: list[CollectionRead] = []


class IndexingState(BaseModel):
    """Documents per indexing state, plus whether the worker is stopped."""

    pending: int = 0
    processing: int = 0
    ready: int = 0
    failed: int = 0
    # Set by an administrator from the Document Centre; the worker then idles.
    paused: bool = False
    paused_at: datetime | None = None
    paused_by: str | None = None
    # Seconds this API process is still holding off for a rate-limited AI provider.
    provider_wait_seconds: int = 0


class DocumentMove(BaseModel):
    document_ids: list[uuid.UUID] = Field(min_length=1)
    # null files the documents at the top level ("Unfiled").
    collection_id: uuid.UUID | None = None


# --------------------------------------------------------------------------- #
# Documents
# --------------------------------------------------------------------------- #
class UploaderBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str


class BoilerModelBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    model_number: str | None


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str | None
    tags: list[str]
    category: DocumentCategory
    original_filename: str
    content_type: str
    extension: str
    size_bytes: int
    status: DocumentStatus
    error_message: str | None
    page_count: int | None
    char_count: int
    chunk_count: int
    embedding_model: str | None
    processed_at: datetime | None
    thumbnail_url: str | None = None
    version: int = 1
    created_at: datetime
    updated_at: datetime
    uploader: UploaderBrief | None = None
    collection: CollectionBrief | None = None
    boiler_models: list[BoilerModelBrief] = []


class DocumentDetail(DocumentRead):
    checksum_sha256: str
    doc_metadata: dict
    text_preview: str | None = None


class DocumentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    description: str | None = None
    tags: list[str] | None = None
    collection_id: uuid.UUID | None = None
    category: DocumentCategory | None = None
    boiler_model_ids: list[uuid.UUID] | None = None


class CategoryCount(BaseModel):
    """A library shelf plus how many documents sit on it."""

    value: str
    label: str
    count: int
    icon: str | None = None
    color: str | None = None
    position: int = 100


class DocumentVersionRead(BaseModel):
    """A superseded file. Still downloadable; never used by the AI."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    version: int
    original_filename: str
    extension: str
    content_type: str
    size_bytes: int
    page_count: int | None
    note: str | None
    replaced_at: datetime
    replaced_by: UploaderBrief | None = None


class RecentlyViewed(BaseModel):
    viewed_at: datetime
    view_count: int
    document: DocumentRead


class UploadResult(BaseModel):
    filename: str
    ok: bool
    document: DocumentRead | None = None
    error: str | None = None


class UploadResponse(BaseModel):
    uploaded: int
    failed: int
    results: list[UploadResult]


class ChunkRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chunk_index: int
    content: str
    page_number: int | None
    token_estimate: int


# --------------------------------------------------------------------------- #
# Search
# --------------------------------------------------------------------------- #
class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    limit: int = Field(10, ge=1, le=50)
    collection_id: uuid.UUID | None = None
    tags: list[str] | None = None
    # Restrict to documents for this model, plus general ones linked to no model.
    boiler_model_id: uuid.UUID | None = None
    min_score: float = Field(0.0, ge=0.0, le=1.0)


class SearchHit(BaseModel):
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_title: str
    original_filename: str
    chunk_index: int
    page_number: int | None
    content: str
    score: float


class SearchResponse(BaseModel):
    query: str
    hits: list[SearchHit]
    took_ms: int


class AskRequest(SearchRequest):
    query: str = Field(min_length=1, max_length=2000)


class AskResponse(BaseModel):
    query: str
    answer: str
    provider: str
    model: str
    sources: list[SearchHit]


# --------------------------------------------------------------------------- #
# Dashboard
# --------------------------------------------------------------------------- #
class DocumentStats(BaseModel):
    total_documents: int
    total_chunks: int
    total_size_bytes: int
    by_status: dict[str, int]
    by_extension: dict[str, int]
    total_users: int
    active_users: int
    # Engineers (role `user`) as opposed to administrators.
    technicians: int = 0
    active_technicians: int = 0
    administrators: int = 0
    boiler_models: int = 0
