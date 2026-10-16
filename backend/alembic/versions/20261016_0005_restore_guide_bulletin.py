"""Seed the Assembly Guide and Technical Bulletin categories again.

Revision ID: 20261016_0005
Revises: 20261015_0004
Create Date: 2026-10-16

Revision 20260917_0003 folded `assembly_guide` into `installation` and
`technical_bulletin` into `service_manual` when the categories were aligned with
the mobile design. Both are named deliverables, so the shelves come back.

Documents moved by that revision are NOT moved back: which ones they were is no
longer recorded, so re-filing them is an editorial job for an administrator.
"""

from __future__ import annotations

import uuid

import sqlalchemy as sa
from alembic import op

revision = "20261016_0005"
down_revision = "20261015_0004"
branch_labels = None
depends_on = None

CATEGORIES = [
    ("assembly_guide", "Assembly Guide", "cube-outline", "primary", 15),
    ("technical_bulletin", "Technical Bulletin", "newspaper-outline", "warning", 85),
]


def upgrade() -> None:
    bind = op.get_bind()
    for slug, name, icon, color, position in CATEGORIES:
        bind.execute(
            sa.text(
                "INSERT INTO document_categories (id, slug, name, icon, color, position, is_system)"
                " VALUES (:id, :slug, :name, :icon, :color, :position, false)"
                " ON CONFLICT (slug) DO NOTHING"
            ),
            {
                "id": uuid.uuid4(),
                "slug": slug,
                "name": name,
                "icon": icon,
                "color": color,
                "position": position,
            },
        )


def downgrade() -> None:
    bind = op.get_bind()
    # Only remove them if nothing was filed there in the meantime.
    for slug, *_ in CATEGORIES:
        bind.execute(
            sa.text(
                "DELETE FROM document_categories WHERE slug = :slug"
                " AND NOT EXISTS (SELECT 1 FROM documents WHERE category = :slug)"
            ),
            {"slug": slug},
        )
