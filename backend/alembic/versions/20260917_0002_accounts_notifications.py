"""User language, password reset codes, notifications.

Revision ID: 20260917_0002
Revises: 20260916_0001
Create Date: 2026-09-17

Idempotent for the same reason as 20260916_0001: a fresh install already has
all of this from create_all before `alembic upgrade head` first runs.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20260917_0002"
down_revision = "20260916_0001"
branch_labels = None
depends_on = None


def _inspector():
    return sa.inspect(op.get_bind())


def _has_table(name: str) -> bool:
    return _inspector().has_table(name)


def _has_column(table: str, column: str) -> bool:
    return any(c["name"] == column for c in _inspector().get_columns(table))


def upgrade() -> None:
    if not _has_column("users", "language"):
        op.add_column(
            "users", sa.Column("language", sa.String(8), server_default="en", nullable=False)
        )

    if not _has_table("password_reset_codes"):
        op.create_table(
            "password_reset_codes",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column("code_hash", sa.String(64), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("attempts", sa.Integer(), nullable=False),
            sa.Column("used_at", sa.DateTime(timezone=True)),
            sa.Column(
                "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
            sa.Column(
                "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
        )
        op.create_index(
            "ix_password_reset_codes_user_id", "password_reset_codes", ["user_id"]
        )

    if not _has_table("notifications"):
        op.create_table(
            "notifications",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column("kind", sa.String(40), nullable=False),
            sa.Column(
                "params", postgresql.JSONB(), server_default=sa.text("'{}'::jsonb"), nullable=False
            ),
            sa.Column("issue_id", sa.Uuid(), sa.ForeignKey("issues.id", ondelete="CASCADE")),
            sa.Column("read_at", sa.DateTime(timezone=True)),
            sa.Column(
                "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
        )
        op.create_index("ix_notifications_issue_id", "notifications", ["issue_id"])
        op.create_index(
            "ix_notifications_user_created", "notifications", ["user_id", "created_at"]
        )


def downgrade() -> None:
    op.drop_table("notifications")
    op.drop_table("password_reset_codes")
    op.drop_column("users", "language")
