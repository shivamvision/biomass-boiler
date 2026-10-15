"""One-shot bootstrap:  python -m app.initial_data

  1. enables the pgvector extension
  2. creates every table + the HNSW vector index
  3. creates the first administrator from FIRST_ADMIN_* settings

Safe to re-run: each step is a no-op if it has already happened. For schema
changes after the first deploy, use Alembic rather than re-running this.
"""

from __future__ import annotations

import logging

from sqlalchemy import select, text

from app.core.config import settings
from app.core.runtime import run_async
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.models import Collection, User, UserRole  # noqa: F401 - registers metadata

logging.basicConfig(level=logging.INFO, format="%(levelname)-8s %(message)s")
logger = logging.getLogger("bootstrap")

DEFAULT_COLLECTIONS = [
    ("Boiler Manuals", "manuals", "Vendor manuals and operating handbooks", "amber"),
    ("Maintenance Logs", "maintenance-logs", "Service records and inspection reports", "emerald"),
    ("Compliance", "compliance", "Emissions, permits and regulatory filings", "sky"),
]


async def create_schema() -> None:
    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)
    logger.info("Schema ready (pgvector enabled, %d tables)", len(Base.metadata.tables))


async def create_first_admin() -> None:
    async with AsyncSessionLocal() as db:
        email = settings.FIRST_ADMIN_EMAIL.lower()
        existing = (
            await db.execute(select(User).where(User.email == email))
        ).scalar_one_or_none()
        if existing is not None:
            logger.info("Administrator %s already exists - skipping", email)
            return

        db.add(
            User(
                email=email,
                full_name=settings.FIRST_ADMIN_NAME,
                hashed_password=hash_password(settings.FIRST_ADMIN_PASSWORD),
                role=UserRole.ADMIN,
                is_active=True,
                must_change_password=True,
            )
        )
        await db.commit()
        logger.info("Created administrator %s", email)
        logger.warning("Sign in and change the bootstrap password immediately.")


async def create_default_collections() -> None:
    async with AsyncSessionLocal() as db:
        existing = (await db.execute(select(Collection.slug))).scalars().all()
        created = 0
        for name, slug, description, color in DEFAULT_COLLECTIONS:
            if slug in existing:
                continue
            db.add(
                Collection(name=name, slug=slug, description=description, color=color)
            )
            created += 1
        await db.commit()
        if created:
            logger.info("Created %d default collection(s)", created)


async def seed_taxonomy() -> None:
    """Document categories, fault types and boiler categories ship with defaults.

    Administrators can rename, reorder and extend them afterwards; re-running
    only adds rows that are missing, so local edits survive.
    """
    from app.models.taxonomy import (
        DEFAULT_BOILER_CATEGORIES,
        DEFAULT_DOCUMENT_CATEGORIES,
        DEFAULT_FAULT_TYPES,
        BoilerCategory,
        DocumentCategoryRecord,
        FaultType,
    )

    async with AsyncSessionLocal() as db:
        created = 0
        for model, defaults in (
            (DocumentCategoryRecord, DEFAULT_DOCUMENT_CATEGORIES),
            (FaultType, DEFAULT_FAULT_TYPES),
            (BoilerCategory, DEFAULT_BOILER_CATEGORIES),
        ):
            existing = set((await db.execute(select(model.slug))).scalars().all())
            for row in defaults:
                if row["slug"] not in existing:
                    db.add(model(**row))
                    created += 1
        await db.commit()
        if created:
            logger.info("Seeded %d taxonomy row(s)", created)


async def main() -> None:
    settings.storage_path.mkdir(parents=True, exist_ok=True)
    await create_schema()
    await create_first_admin()
    await create_default_collections()
    await seed_taxonomy()
    await engine.dispose()
    logger.info("Bootstrap complete.")


if __name__ == "__main__":
    run_async(main())
