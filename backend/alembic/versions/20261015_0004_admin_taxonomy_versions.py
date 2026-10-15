"""Admin-managed taxonomy (document categories, fault types, boiler categories),
document version history, and fault type on cases.

Revision ID: 20261015_0004
Revises: 20260917_0003
Create Date: 2026-10-15

Idempotent like the earlier revisions. Note the order: the lookup tables are
created and seeded *before* documents.category gains its foreign key, so every
existing document already points at a row that exists.
"""

from __future__ import annotations

import uuid

import sqlalchemy as sa
from alembic import op

revision = "20261015_0004"
down_revision = "20260917_0003"
branch_labels = None
depends_on = None

DOCUMENT_CATEGORIES = [
    ("installation", "Installation", "construct-outline", "primary", 10, False),
    ("operation", "Operation", "settings-outline", "teal", 20, False),
    ("troubleshooting", "Troubleshooting", "warning-outline", "danger", 30, False),
    ("maintenance", "Maintenance", "build-outline", "purple", 40, False),
    ("user_manual", "User Manual", "book-outline", "info", 50, False),
    ("service_manual", "Service Manual", "document-text-outline", "danger", 60, False),
    ("technical_manual", "Technical Manual", "library-outline", "info", 70, False),
    ("service_bulletin", "Service Bulletin", "megaphone-outline", "warning", 80, False),
    ("wiring_diagram", "Wiring Diagram", "git-network-outline", "warning", 90, False),
    ("parts_image", "Parts Image", "cube-outline", "slate", 100, False),
    ("image", "Image", "image-outline", "slate", 110, False),
    ("other", "Other", "document-outline", "slate", 999, True),
]

FAULT_TYPES = [
    ("ignition_failure", "Ignition / flame failure", 10),
    ("fuel_feed", "Fuel feed or auger jam", 20),
    ("ash_removal", "Ash removal", 30),
    ("flue_gas", "Flue gas temperature / draught", 40),
    ("sensor_fault", "Sensor or probe fault", 50),
    ("electrical", "Electrical / wiring", 60),
    ("hydraulic", "Hydraulic / pressure", 70),
    ("control_unit", "Control unit or software", 80),
    ("cleaning", "Cleaning / heat exchanger", 90),
    ("other", "Other", 999),
]

BOILER_CATEGORIES = [
    ("pellet", "Pellet Boilers", "leaf-outline", 10),
    ("wood_chip", "Wood Chip Boilers", "cloud-outline", 20),
    ("log_wood", "Log Wood Boilers", "flame-outline", 30),
]


def _inspector():
    return sa.inspect(op.get_bind())


def _has_table(name: str) -> bool:
    return _inspector().has_table(name)


def _has_column(table: str, column: str) -> bool:
    return any(c["name"] == column for c in _inspector().get_columns(table))


def _has_fk(table: str, referred: str) -> bool:
    return any(fk["referred_table"] == referred for fk in _inspector().get_foreign_keys(table))


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def upgrade() -> None:
    bind = op.get_bind()

    # --- lookup tables ------------------------------------------------------
    if not _has_table("document_categories"):
        op.create_table(
            "document_categories",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("slug", sa.String(40), nullable=False, unique=True),
            sa.Column("name", sa.String(80), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("icon", sa.String(40)),
            sa.Column("color", sa.String(20)),
            sa.Column("position", sa.Integer(), nullable=False, server_default="100"),
            sa.Column("is_system", sa.Boolean(), nullable=False, server_default=sa.false()),
            *_timestamps(),
        )
        op.create_index("ix_document_categories_slug", "document_categories", ["slug"], unique=True)

    if not _has_table("fault_types"):
        op.create_table(
            "fault_types",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("slug", sa.String(60), nullable=False, unique=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("position", sa.Integer(), nullable=False, server_default="100"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            *_timestamps(),
        )
        op.create_index("ix_fault_types_slug", "fault_types", ["slug"], unique=True)

    if not _has_table("boiler_categories"):
        op.create_table(
            "boiler_categories",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("slug", sa.String(60), nullable=False, unique=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("icon", sa.String(40)),
            sa.Column("position", sa.Integer(), nullable=False, server_default="100"),
            *_timestamps(),
        )
        op.create_index("ix_boiler_categories_slug", "boiler_categories", ["slug"], unique=True)

    # --- seed (only rows that are missing) ----------------------------------
    # ON CONFLICT rather than WHERE NOT EXISTS: repeating :slug in both halves
    # leaves Postgres unable to deduce the parameter's type.
    for slug, name, icon, color, position, is_system in DOCUMENT_CATEGORIES:
        bind.execute(
            sa.text(
                "INSERT INTO document_categories (id, slug, name, icon, color, position, is_system)"
                " VALUES (:id, :slug, :name, :icon, :color, :position, :is_system)"
                " ON CONFLICT (slug) DO NOTHING"
            ),
            {
                "id": uuid.uuid4(),
                "slug": slug,
                "name": name,
                "icon": icon,
                "color": color,
                "position": position,
                "is_system": is_system,
            },
        )
    for slug, name, position in FAULT_TYPES:
        bind.execute(
            sa.text(
                "INSERT INTO fault_types (id, slug, name, position)"
                " VALUES (:id, :slug, :name, :position) ON CONFLICT (slug) DO NOTHING"
            ),
            {"id": uuid.uuid4(), "slug": slug, "name": name, "position": position},
        )
    for slug, name, icon, position in BOILER_CATEGORIES:
        bind.execute(
            sa.text(
                "INSERT INTO boiler_categories (id, slug, name, icon, position)"
                " VALUES (:id, :slug, :name, :icon, :position) ON CONFLICT (slug) DO NOTHING"
            ),
            {"id": uuid.uuid4(), "slug": slug, "name": name, "icon": icon, "position": position},
        )

    # Any category value without a row (hand-edited data) falls back to Other,
    # so the foreign key below can be added safely.
    bind.execute(
        sa.text(
            "UPDATE documents SET category = 'other'"
            " WHERE category NOT IN (SELECT slug FROM document_categories)"
        )
    )
    if not _has_fk("documents", "document_categories"):
        op.create_foreign_key(
            "fk_documents_category",
            "documents",
            "document_categories",
            ["category"],
            ["slug"],
            ondelete="RESTRICT",
            onupdate="CASCADE",
        )

    # --- document versions --------------------------------------------------
    if not _has_column("documents", "version"):
        op.add_column(
            "documents",
            sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        )
    if not _has_table("document_versions"):
        op.create_table(
            "document_versions",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "document_id",
                sa.Uuid(),
                sa.ForeignKey("documents.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("original_filename", sa.String(500), nullable=False),
            sa.Column("storage_key", sa.String(700), nullable=False),
            sa.Column("content_type", sa.String(160), nullable=False),
            sa.Column("extension", sa.String(20), nullable=False),
            sa.Column("size_bytes", sa.BigInteger(), nullable=False),
            sa.Column("checksum_sha256", sa.String(64), nullable=False),
            sa.Column("page_count", sa.Integer()),
            sa.Column("note", sa.String(300)),
            sa.Column("replaced_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
            sa.Column(
                "replaced_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
            sa.UniqueConstraint("document_id", "version", name="uq_document_version"),
        )
        op.create_index("ix_document_versions_document_id", "document_versions", ["document_id"])

    # --- boiler model category ----------------------------------------------
    if not _has_column("boiler_models", "category_id"):
        op.add_column(
            "boiler_models",
            sa.Column(
                "category_id",
                sa.Uuid(),
                sa.ForeignKey("boiler_categories.id", ondelete="SET NULL"),
            ),
        )
        op.create_index("ix_boiler_models_category_id", "boiler_models", ["category_id"])

    # --- fault type on cases -------------------------------------------------
    if not _has_column("issues", "fault_type_id"):
        op.add_column(
            "issues",
            sa.Column(
                "fault_type_id", sa.Uuid(), sa.ForeignKey("fault_types.id", ondelete="SET NULL")
            ),
        )
        op.create_index("ix_issues_fault_type_id", "issues", ["fault_type_id"])


def downgrade() -> None:
    op.drop_column("issues", "fault_type_id")
    op.drop_column("boiler_models", "category_id")
    op.drop_table("document_versions")
    op.drop_column("documents", "version")
    op.drop_constraint("fk_documents_category", "documents", type_="foreignkey")
    op.drop_table("boiler_categories")
    op.drop_table("fault_types")
    op.drop_table("document_categories")
