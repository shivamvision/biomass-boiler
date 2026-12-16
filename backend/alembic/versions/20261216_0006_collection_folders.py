"""Nested folders: collections gain a parent.

Revision ID: 20261216_0006
Revises: 20261016_0005
Create Date: 2026-12-16

The document centre becomes a folder tree (folders inside folders, with a
breadcrumb path). Existing collections keep working unchanged as top-level
folders: `parent_id` is NULL for all of them.

Idempotent like the earlier revisions.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "20261216_0006"
down_revision = "20261016_0005"
branch_labels = None
depends_on = None

FK_NAME = "fk_collections_parent_id_collections"
INDEX_NAME = "ix_collections_parent_id"


def _inspector():
    return sa.inspect(op.get_bind())


def _has_column(table: str, column: str) -> bool:
    return any(c["name"] == column for c in _inspector().get_columns(table))


def _has_index(table: str, name: str) -> bool:
    return any(ix["name"] == name for ix in _inspector().get_indexes(table))


def _has_parent_fk() -> bool:
    # A database built by `python -m app.initial_data` already has this FK under
    # SQLAlchemy's default name, so match on what it constrains, not its name.
    return any(
        fk["referred_table"] == "collections" and fk["constrained_columns"] == ["parent_id"]
        for fk in _inspector().get_foreign_keys("collections")
    )


def _parent_fk_name() -> str | None:
    for fk in _inspector().get_foreign_keys("collections"):
        if fk["referred_table"] == "collections" and fk["constrained_columns"] == ["parent_id"]:
            return fk["name"]
    return None


def upgrade() -> None:
    if not _has_column("collections", "parent_id"):
        op.add_column(
            "collections",
            sa.Column("parent_id", sa.Uuid(), nullable=True),
        )
    if not _has_parent_fk():
        op.create_foreign_key(
            FK_NAME, "collections", "collections", ["parent_id"], ["id"], ondelete="SET NULL"
        )
    if not _has_index("collections", INDEX_NAME):
        op.create_index(INDEX_NAME, "collections", ["parent_id"])


def downgrade() -> None:
    # Flatten first so no folder points at a column that is about to go.
    op.execute("UPDATE collections SET parent_id = NULL")
    if _has_index("collections", INDEX_NAME):
        op.drop_index(INDEX_NAME, table_name="collections")
    fk_name = _parent_fk_name()
    if fk_name:
        op.drop_constraint(fk_name, "collections", type_="foreignkey")
    if _has_column("collections", "parent_id"):
        op.drop_column("collections", "parent_id")
