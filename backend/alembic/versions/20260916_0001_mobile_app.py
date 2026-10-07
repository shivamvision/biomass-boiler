"""Mobile app: boiler models, document categories, views, issues, conversations.

Revision ID: 20260916_0001
Revises:
Create Date: 2026-09-16

Idempotent on purpose. A fresh install builds the schema with
`python -m app.initial_data` (Base.metadata.create_all), which already contains
everything below, and deploy.sh then runs `alembic upgrade head` on every later
deploy. So each step checks what exists instead of assuming a blank slate.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20260916_0001"
down_revision = None
branch_labels = None
depends_on = None


def _inspector():
    return sa.inspect(op.get_bind())


def _has_table(name: str) -> bool:
    return _inspector().has_table(name)


def _has_column(table: str, column: str) -> bool:
    return any(c["name"] == column for c in _inspector().get_columns(table))


def _has_index(table: str, index: str) -> bool:
    return any(i["name"] == index for i in _inspector().get_indexes(table))


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def upgrade() -> None:
    # --- documents.category -------------------------------------------------
    if not _has_column("documents", "category"):
        op.add_column(
            "documents",
            sa.Column("category", sa.String(40), server_default="other", nullable=False),
        )
    if not _has_index("documents", "ix_documents_category"):
        op.create_index("ix_documents_category", "documents", ["category"])

    # --- boiler models ------------------------------------------------------
    if not _has_table("boiler_models"):
        op.create_table(
            "boiler_models",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("slug", sa.String(220), nullable=False),
            sa.Column("manufacturer", sa.String(200)),
            sa.Column("model_number", sa.String(120)),
            sa.Column("series", sa.String(120)),
            sa.Column("fuel_type", sa.String(80)),
            sa.Column("output_kw", sa.Float()),
            sa.Column("description", sa.Text()),
            sa.Column("is_active", sa.Boolean(), nullable=False),
            sa.Column("created_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
            *_timestamps(),
        )
        op.create_index("ix_boiler_models_name", "boiler_models", ["name"])
        op.create_index("ix_boiler_models_slug", "boiler_models", ["slug"], unique=True)
        op.create_index("ix_boiler_models_model_number", "boiler_models", ["model_number"])

    if not _has_table("document_boiler_models"):
        op.create_table(
            "document_boiler_models",
            sa.Column(
                "document_id",
                sa.Uuid(),
                sa.ForeignKey("documents.id", ondelete="CASCADE"),
                primary_key=True,
            ),
            sa.Column(
                "boiler_model_id",
                sa.Uuid(),
                sa.ForeignKey("boiler_models.id", ondelete="CASCADE"),
                primary_key=True,
            ),
        )
        op.create_index(
            "ix_document_boiler_models_boiler_model_id",
            "document_boiler_models",
            ["boiler_model_id"],
        )

    # --- recently viewed ----------------------------------------------------
    if not _has_table("document_views"):
        op.create_table(
            "document_views",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column(
                "document_id",
                sa.Uuid(),
                sa.ForeignKey("documents.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("view_count", sa.Integer(), nullable=False),
            sa.Column(
                "viewed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
            sa.UniqueConstraint("user_id", "document_id", name="uq_document_view_per_user"),
        )
        op.create_index("ix_document_views_document_id", "document_views", ["document_id"])
        op.create_index(
            "ix_document_views_user_viewed", "document_views", ["user_id", "viewed_at"]
        )

    # --- issues -------------------------------------------------------------
    if not _has_table("issues"):
        op.create_table(
            "issues",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("number", sa.Integer(), sa.Identity(), nullable=False, unique=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("status", sa.String(20), nullable=False),
            sa.Column("priority", sa.String(20), nullable=False),
            sa.Column("assistance_method", sa.String(20)),
            sa.Column("serial_number", sa.String(120)),
            sa.Column("site_name", sa.String(200)),
            sa.Column("resolution_notes", sa.Text()),
            sa.Column("resolved_at", sa.DateTime(timezone=True)),
            sa.Column(
                "boiler_model_id",
                sa.Uuid(),
                sa.ForeignKey("boiler_models.id", ondelete="SET NULL"),
            ),
            sa.Column("reported_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
            *_timestamps(),
        )
        op.create_index("ix_issues_status", "issues", ["status"])
        op.create_index("ix_issues_boiler_model_id", "issues", ["boiler_model_id"])
        op.create_index("ix_issues_reported_by_id", "issues", ["reported_by_id"])
        op.create_index("ix_issues_status_created", "issues", ["status", "created_at"])

    if not _has_table("issue_documents"):
        op.create_table(
            "issue_documents",
            sa.Column(
                "issue_id",
                sa.Uuid(),
                sa.ForeignKey("issues.id", ondelete="CASCADE"),
                primary_key=True,
            ),
            sa.Column(
                "document_id",
                sa.Uuid(),
                sa.ForeignKey("documents.id", ondelete="CASCADE"),
                primary_key=True,
            ),
            sa.Column(
                "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
        )
        op.create_index("ix_issue_documents_document_id", "issue_documents", ["document_id"])

    # --- AI assistant conversations -----------------------------------------
    if not _has_table("conversations"):
        op.create_table(
            "conversations",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column(
                "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column("issue_id", sa.Uuid(), sa.ForeignKey("issues.id", ondelete="SET NULL")),
            sa.Column(
                "boiler_model_id",
                sa.Uuid(),
                sa.ForeignKey("boiler_models.id", ondelete="SET NULL"),
            ),
            sa.Column("last_message_at", sa.DateTime(timezone=True)),
            *_timestamps(),
        )
        op.create_index("ix_conversations_issue_id", "conversations", ["issue_id"])
        op.create_index("ix_conversations_boiler_model_id", "conversations", ["boiler_model_id"])
        op.create_index(
            "ix_conversations_user_updated", "conversations", ["user_id", "updated_at"]
        )

    if not _has_table("conversation_messages"):
        op.create_table(
            "conversation_messages",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "conversation_id",
                sa.Uuid(),
                sa.ForeignKey("conversations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("role", sa.String(20), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column(
                "sources",
                postgresql.JSONB(),
                server_default=sa.text("'[]'::jsonb"),
                nullable=False,
            ),
            sa.Column("provider", sa.String(60)),
            sa.Column("model", sa.String(120)),
            sa.Column(
                "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
        )
        op.create_index(
            "ix_conversation_messages_conversation_id",
            "conversation_messages",
            ["conversation_id"],
        )


def downgrade() -> None:
    op.drop_table("conversation_messages")
    op.drop_table("conversations")
    op.drop_table("issue_documents")
    op.drop_table("issues")
    op.drop_table("document_views")
    op.drop_table("document_boiler_models")
    op.drop_table("boiler_models")
    op.drop_index("ix_documents_category", table_name="documents")
    op.drop_column("documents", "category")
