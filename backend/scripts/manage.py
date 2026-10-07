"""Operational CLI for tasks with no UI — run it on the server over SSH.

    python -m scripts.manage create-admin  --email a@b.com --name "Jane Roe"
    python -m scripts.manage reset-password --email a@b.com
    python -m scripts.manage list-users
    python -m scripts.manage delete-user   --email a@b.com
    python -m scripts.manage generate-thumbnails [--force]

Omit --password and a strong one is generated and printed once. This is the
recovery path when every administrator is locked out, so it deliberately does
not require an existing login — protect shell access to the server accordingly.
"""

from __future__ import annotations

import argparse
import asyncio
import secrets
import string
import sys
from datetime import datetime, timezone

from sqlalchemy import select, update

from app.core.runtime import run_async
from app.core.security import hash_password
from app.db.session import AsyncSessionLocal, engine
from app.models.user import RefreshToken, User, UserRole

_ALPHABET = string.ascii_letters + string.digits + "!@#$%^&*"


def generate_password(length: int = 18) -> str:
    while True:
        candidate = "".join(secrets.choice(_ALPHABET) for _ in range(length))
        if (
            any(c.islower() for c in candidate)
            and any(c.isupper() for c in candidate)
            and any(c.isdigit() for c in candidate)
        ):
            return candidate


async def _revoke_sessions(db, user_id) -> None:
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )


async def create_admin(email: str, name: str, password: str | None, force: bool) -> int:
    email = email.strip().lower()
    generated = password is None
    password = password or generate_password()

    async with AsyncSessionLocal() as db:
        existing = (
            await db.execute(select(User).where(User.email == email))
        ).scalar_one_or_none()

        if existing is not None:
            if not force:
                print(f"ERR {email} already exists. Use --force to promote and reset it.")
                return 1
            existing.full_name = name or existing.full_name
            existing.hashed_password = hash_password(password)
            existing.role = UserRole.ADMIN
            existing.is_active = True
            existing.must_change_password = True
            await _revoke_sessions(db, existing.id)
            await db.commit()
            print(f"OK  Promoted and reset {email}")
        else:
            db.add(
                User(
                    email=email,
                    full_name=name,
                    hashed_password=hash_password(password),
                    role=UserRole.ADMIN,
                    is_active=True,
                    must_change_password=True,
                )
            )
            await db.commit()
            print(f"OK  Created administrator {email}")

    if generated:
        print(f"  password: {password}")
        print("  Shown once - store it now. It must be changed at first sign-in.")
    return 0


async def reset_password(email: str, password: str | None) -> int:
    email = email.strip().lower()
    generated = password is None
    password = password or generate_password()

    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            print(f"ERR No user with email {email}")
            return 1
        user.hashed_password = hash_password(password)
        user.must_change_password = True
        await _revoke_sessions(db, user.id)
        await db.commit()

    print(f"OK  Password reset for {email}; all sessions signed out")
    if generated:
        print(f"  password: {password}")
    return 0


async def list_users() -> int:
    async with AsyncSessionLocal() as db:
        users = list((await db.execute(select(User).order_by(User.email))).scalars())
    if not users:
        print("No users.")
        return 0
    print(f"{'EMAIL':<34} {'ROLE':<7} {'ACTIVE':<7} LAST SIGN-IN")
    for user in users:
        last = user.last_login_at.strftime("%Y-%m-%d %H:%M") if user.last_login_at else "never"
        print(
            f"{user.email:<34} {user.role.value:<7} "
            f"{'yes' if user.is_active else 'no':<7} {last}"
        )
    return 0


async def delete_user(email: str) -> int:
    email = email.strip().lower()
    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            print(f"ERR No user with email {email}")
            return 1

        if user.role == UserRole.ADMIN:
            remaining = list(
                (
                    await db.execute(
                        select(User).where(
                            User.role == UserRole.ADMIN,
                            User.is_active.is_(True),
                            User.id != user.id,
                        )
                    )
                ).scalars()
            )
            if not remaining:
                print("ERR Refusing to delete the last active administrator.")
                return 1

        await db.delete(user)
        await db.commit()
    print(f"OK  Deleted {email}. Their documents were kept and are now unassigned.")
    return 0


async def generate_thumbnails(force: bool) -> int:
    """Covers for documents indexed before thumbnails existed (or all, with --force)."""
    from app.models.document import Document, DocumentStatus
    from app.services.ingestion import attach_thumbnail
    from app.services.storage import StorageError, storage

    async with AsyncSessionLocal() as db:
        stmt = select(Document).where(Document.status == DocumentStatus.READY)
        if not force:
            stmt = stmt.where(Document.thumbnail_key.is_(None))
        documents = list((await db.execute(stmt)).scalars())
        made = 0
        for document in documents:
            try:
                path = storage.absolute_path(document.storage_key)
            except StorageError as exc:
                print(f"ERR {document.original_filename}: {exc}")
                continue
            previous = await attach_thumbnail(document, path)
            if document.thumbnail_key and document.thumbnail_key != previous:
                await db.commit()
                if previous:
                    storage.delete(previous)
                made += 1
                print(f"OK  {document.original_filename}")
    print(f"{made} thumbnail(s) generated for {len(documents)} document(s)")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="scripts.manage", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("create-admin", help="Create (or --force promote) an administrator")
    p.add_argument("--email", required=True)
    p.add_argument("--name", default="Administrator")
    p.add_argument("--password", default=None, help="Omit to generate one")
    p.add_argument("--force", action="store_true", help="Overwrite if the email exists")

    p = sub.add_parser("reset-password", help="Reset any user's password")
    p.add_argument("--email", required=True)
    p.add_argument("--password", default=None, help="Omit to generate one")

    sub.add_parser("list-users", help="List every account")

    p = sub.add_parser("delete-user", help="Delete an account (documents are kept)")
    p.add_argument("--email", required=True)

    p = sub.add_parser("generate-thumbnails", help="Render document covers that are missing")
    p.add_argument("--force", action="store_true", help="Regenerate every cover")

    args = parser.parse_args()

    async def dispatch() -> int:
        try:
            if args.command == "create-admin":
                return await create_admin(args.email, args.name, args.password, args.force)
            if args.command == "reset-password":
                return await reset_password(args.email, args.password)
            if args.command == "list-users":
                return await list_users()
            if args.command == "delete-user":
                return await delete_user(args.email)
            if args.command == "generate-thumbnails":
                return await generate_thumbnails(args.force)
            return 1
        finally:
            await engine.dispose()

    return run_async(dispatch())


if __name__ == "__main__":
    sys.exit(main())
