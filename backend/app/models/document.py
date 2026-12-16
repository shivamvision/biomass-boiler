from __future__ import annotations

import enum
import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.config import settings
from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

from app.models.boiler import document_boiler_models

if TYPE_CHECKING:
    from app.models.boiler import BoilerModel
    from app.models.user import User


class DocumentStatus(str, enum.Enum):
    PENDING = "pending"        # stored on disk, queued for processing
    PROCESSING = "processing"  # extracting + chunking + embedding
    READY = "ready"            # searchable
    FAILED = "failed"          # see error_message


# Category slugs are rows in `document_categories` (admin-managed), not an enum.
# These two are relied on by code: uploads fall back to OTHER, and image files
# are filed under IMAGE unless the uploader says otherwise.
OTHER_CATEGORY = "other"
IMAGE_CATEGORY = "image"


class Collection(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A folder in the document centre.

    Folders nest: `parent_id` is NULL for a top-level folder. A document sits in
    exactly one folder (or none, "unfiled" at the root). The database never
    deletes a subtree on its own: `ondelete=SET NULL` means an orphaned child
    would float to the root, and the API moves children up explicitly instead.
    """

    __tablename__ = "collections"

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(220), unique=True, index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    color: Mapped[str] = mapped_column(String(20), default="slate", nullable=False)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("collections.id", ondelete="SET NULL"), index=True
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )

    parent: Mapped["Collection | None"] = relationship(
        remote_side="Collection.id", back_populates="children", foreign_keys=[parent_id]
    )
    children: Mapped[list["Collection"]] = relationship(
        back_populates="parent", foreign_keys=[parent_id]
    )
    documents: Mapped[list["Document"]] = relationship(back_populates="collection")


class Document(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "documents"

    # --- identity ---
    title: Mapped[str] = mapped_column(String(500), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(60)), default=list, nullable=False)
    category: Mapped[str] = mapped_column(
        String(40),
        ForeignKey("document_categories.slug", ondelete="RESTRICT", onupdate="CASCADE"),
        default=OTHER_CATEGORY,
        server_default=OTHER_CATEGORY,
        nullable=False,
        index=True,
    )

    # --- file ---
    original_filename: Mapped[str] = mapped_column(String(500), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(700), unique=True, nullable=False)
    content_type: Mapped[str] = mapped_column(String(160), nullable=False)
    extension: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    checksum_sha256: Mapped[str] = mapped_column(String(64), index=True, nullable=False)

    # --- pipeline ---
    status: Mapped[DocumentStatus] = mapped_column(
        Enum(
            DocumentStatus,
            name="document_status",
            native_enum=False,
            length=20,
            values_callable=lambda enum: [m.value for m in enum],
        ),
        default=DocumentStatus.PENDING,
        nullable=False,
        index=True,
    )
    error_message: Mapped[str | None] = mapped_column(Text)
    page_count: Mapped[int | None] = mapped_column(Integer)
    char_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    extracted_text: Mapped[str | None] = mapped_column(Text)
    embedding_model: Mapped[str | None] = mapped_column(String(120))
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    doc_metadata: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    # WebP cover (PDF page 1, or the image itself). Optional: generation failures
    # never fail ingestion.
    thumbnail_key: Mapped[str | None] = mapped_column(String(700))
    # Bumped each time a new file replaces this one; previous files live on in
    # `document_versions` and stay downloadable.
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)

    # --- ownership ---
    uploaded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    collection_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("collections.id", ondelete="SET NULL"), index=True
    )

    uploader: Mapped["User | None"] = relationship(
        back_populates="documents", foreign_keys=[uploaded_by_id]
    )
    collection: Mapped["Collection | None"] = relationship(back_populates="documents")
    boiler_models: Mapped[list["BoilerModel"]] = relationship(
        secondary=document_boiler_models, back_populates="documents"
    )
    chunks: Mapped[list["DocumentChunk"]] = relationship(
        back_populates="document", cascade="all, delete-orphan", passive_deletes=True
    )
    versions: Mapped[list["DocumentVersion"]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="DocumentVersion.version.desc()",
    )

    __table_args__ = (
        Index("ix_documents_status_created", "status", "created_at"),
    )

    @property
    def thumbnail_url(self) -> str | None:
        if not self.thumbnail_key:
            return None
        version = int(self.processed_at.timestamp()) if self.processed_at else 0
        return f"{settings.API_V1_PREFIX}/documents/{self.id}/thumbnail?v={version}"


class DocumentVersion(Base, UUIDPrimaryKeyMixin):
    """A superseded file of a document, kept so old revisions stay downloadable.

    Only the current file is indexed for the AI, so the assistant never quotes a
    manual that has been replaced.
    """

    __tablename__ = "document_versions"

    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True, nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(500), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(700), nullable=False)
    content_type: Mapped[str] = mapped_column(String(160), nullable=False)
    extension: Mapped[str] = mapped_column(String(20), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    checksum_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    page_count: Mapped[int | None] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(String(300))
    replaced_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    replaced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    document: Mapped["Document"] = relationship(back_populates="versions")
    replaced_by: Mapped["User | None"] = relationship()

    __table_args__ = (
        UniqueConstraint("document_id", "version", name="uq_document_version"),
    )


class DocumentView(Base, UUIDPrimaryKeyMixin):
    """One row per (user, document): powers "Recently viewed" in the mobile app."""

    __tablename__ = "document_views"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True, nullable=False
    )
    view_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    viewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    document: Mapped["Document"] = relationship()

    __table_args__ = (
        UniqueConstraint("user_id", "document_id", name="uq_document_view_per_user"),
        Index("ix_document_views_user_viewed", "user_id", "viewed_at"),
    )


class DocumentChunk(Base, UUIDPrimaryKeyMixin):
    """One embedded slice of a document. This is the vector search unit."""

    __tablename__ = "document_chunks"

    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True, nullable=False
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    token_estimate: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    page_number: Mapped[int | None] = mapped_column(Integer)
    embedding: Mapped[list[float]] = mapped_column(Vector(settings.EMBEDDING_DIM))

    document: Mapped["Document"] = relationship(back_populates="chunks")

    __table_args__ = (
        UniqueConstraint("document_id", "chunk_index", name="uq_chunk_per_document"),
        # HNSW index for cosine distance. Built by Alembic / init_db.
        Index(
            "ix_document_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )
