import uuid
from datetime import datetime

from pydantic import BaseModel

from app.schemas.document import CategoryCount


class FaultCount(BaseModel):
    """One row of "Most common faults"."""

    fault_type_id: uuid.UUID | None
    slug: str | None
    name: str
    count: int
    open_count: int


class FaultStats(BaseModel):
    total_cases: int
    categorised: int
    uncategorised: int
    period_days: int | None
    items: list[FaultCount]


class FailedDocument(BaseModel):
    id: uuid.UUID
    title: str
    original_filename: str
    error_message: str | None


class KnowledgeStats(BaseModel):
    """What the AI assistant can actually answer from."""

    documents: int
    indexed: int
    pending: int
    processing: int
    failed: int
    # Images and other files with no text layer: stored, never embedded.
    not_indexable: int
    chunks: int
    embedding_models: list[str]
    last_indexed_at: datetime | None
    by_category: list[CategoryCount]
    failures: list[FailedDocument]
    boiler_models_without_documents: int
