"""Design pass: new document categories, boiler model photos/specs, thumbnails,
favorites, profile + address, registered boilers, support settings.

Revision ID: 20260917_0003
Revises: 20260917_0002
Create Date: 2026-09-17

Idempotent like the earlier revisions (fresh installs get the schema from
create_all first). The category remap is a no-op once old values are gone.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20260917_0003"
down_revision = "20260917_0002"
branch_labels = None
depends_on = None

# Old library shelves -> the design's document categories.
CATEGORY_REMAP = {
    "installation_manual": "installation",
    "assembly_guide": "installation",
    "technical_bulletin": "service_manual",
}


def _inspector():
    return sa.inspect(op.get_bind())


def _has_table(name: str) -> bool:
    return _inspector().has_table(name)


def _has_column(table: str, column: str) -> bool:
    return any(c["name"] == column for c in _inspector().get_columns(table))


def _add_column(table: str, column: sa.Column) -> None:
    if not _has_column(table, column.name):
        op.add_column(table, column)


def upgrade() -> None:
    bind = op.get_bind()

    # --- document categories + thumbnails ---------------------------------------
    for old, new in CATEGORY_REMAP.items():
        bind.execute(
            sa.text("UPDATE documents SET category = :new WHERE category = :old"),
            {"old": old, "new": new},
        )
    _add_column("documents", sa.Column("thumbnail_key", sa.String(700)))

    # --- boiler models --------------------------------------------------------------
    _add_column("boiler_models", sa.Column("output_min_kw", sa.Float()))
    _add_column("boiler_models", sa.Column("output_max_kw", sa.Float()))
    if _has_column("boiler_models", "output_kw"):
        bind.execute(
            sa.text(
                "UPDATE boiler_models SET output_max_kw = output_kw "
                "WHERE output_kw IS NOT NULL AND output_max_kw IS NULL"
            )
        )
        op.drop_column("boiler_models", "output_kw")
    _add_column(
        "boiler_models",
        sa.Column(
            "features", postgresql.ARRAY(sa.String(40)), server_default="{}", nullable=False
        ),
    )
    _add_column(
        "boiler_models",
        sa.Column(
            "specifications",
            postgresql.JSONB(),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )
    _add_column("boiler_models", sa.Column("image_key", sa.String(700)))
    _add_column("boiler_models", sa.Column("image_updated_at", sa.DateTime(timezone=True)))

    # --- user profile + notification preferences -----------------------------------
    for name, length in (
        ("phone", 40),
        ("company", 200),
        ("job_title", 120),
        ("address_line1", 200),
        ("address_line2", 200),
        ("city", 120),
        ("postal_code", 20),
        ("region", 120),
        ("country", 120),
    ):
        _add_column("users", sa.Column(name, sa.String(length)))
    for name in ("notify_case_updates", "notify_new_cases"):
        _add_column(
            "users", sa.Column(name, sa.Boolean(), server_default=sa.true(), nullable=False)
        )

    # --- favorites --------------------------------------------------------------------
    if not _has_table("favorites"):
        op.create_table(
            "favorites",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column("document_id", sa.Uuid(), sa.ForeignKey("documents.id", ondelete="CASCADE")),
            sa.Column(
                "boiler_model_id", sa.Uuid(), sa.ForeignKey("boiler_models.id", ondelete="CASCADE")
            ),
            sa.Column(
                "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
            sa.CheckConstraint(
                "(document_id IS NULL) <> (boiler_model_id IS NULL)",
                name="ck_favorite_exactly_one_target",
            ),
            sa.UniqueConstraint("user_id", "document_id", name="uq_favorite_document"),
            sa.UniqueConstraint("user_id", "boiler_model_id", name="uq_favorite_boiler_model"),
        )
        op.create_index("ix_favorites_document_id", "favorites", ["document_id"])
        op.create_index("ix_favorites_boiler_model_id", "favorites", ["boiler_model_id"])
        op.create_index("ix_favorites_user_created", "favorites", ["user_id", "created_at"])

    # --- registered boilers --------------------------------------------------------------
    if not _has_table("user_boilers"):
        op.create_table(
            "user_boilers",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column(
                "boiler_model_id",
                sa.Uuid(),
                sa.ForeignKey("boiler_models.id", ondelete="SET NULL"),
            ),
            sa.Column("nickname", sa.String(120)),
            sa.Column("serial_number", sa.String(120)),
            sa.Column("site_name", sa.String(200)),
            sa.Column("site_address", sa.Text()),
            sa.Column("installed_on", sa.Date()),
            sa.Column("notes", sa.Text()),
            sa.Column(
                "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
            sa.Column(
                "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
        )
        op.create_index("ix_user_boilers_user_id", "user_boilers", ["user_id"])
        op.create_index("ix_user_boilers_boiler_model_id", "user_boilers", ["boiler_model_id"])

    # --- app settings ---------------------------------------------------------------------
    if not _has_table("app_settings"):
        op.create_table(
            "app_settings",
            sa.Column("key", sa.String(80), primary_key=True),
            sa.Column(
                "value", postgresql.JSONB(), server_default=sa.text("'{}'::jsonb"), nullable=False
            ),
            sa.Column(
                "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
        )


def downgrade() -> None:
    op.drop_table("app_settings")
    op.drop_table("user_boilers")
    op.drop_table("favorites")
    for name in (
        "notify_new_cases",
        "notify_case_updates",
        "country",
        "region",
        "postal_code",
        "city",
        "address_line2",
        "address_line1",
        "job_title",
        "company",
        "phone",
    ):
        op.drop_column("users", name)
    for name in ("image_updated_at", "image_key", "specifications", "features", "output_min_kw"):
        op.drop_column("boiler_models", name)
    op.alter_column("boiler_models", "output_max_kw", new_column_name="output_kw")
    op.drop_column("documents", "thumbnail_key")
