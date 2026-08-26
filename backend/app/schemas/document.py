import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.document import DocumentStatus


# --------------------------------------------------------------------------- #
# Collections
# --------------------------------------------------------------------------- #
class CollectionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    color: str = "slate"


class CollectionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    color: str | None = None


class CollectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    description: str | None
    color: str
    created_at: datetime
    document_count: int = 0


# --------------------------------------------------------------------------- #
# Documents
# --------------------------------------------------------------------------- #
class UploaderBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str


class CollectionBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    color: str


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str | None
    tags: list[str]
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
    created_at: datetime
    updated_at: datetime
    uploader: UploaderBrief | None = None
    collection: CollectionBrief | None = None


class DocumentDetail(DocumentRead):
    checksum_sha256: str
    doc_metadata: dict
    text_preview: str | None = None


class DocumentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    description: str | None = None
    tags: list[str] | None = None
    collection_id: uuid.UUID | None = None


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
