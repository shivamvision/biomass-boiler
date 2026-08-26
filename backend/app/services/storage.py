"""Local-filesystem document storage.

Files land in  STORAGE_DIR/<yyyy>/<mm>/<uuid><ext>  so no directory ever grows
unbounded and the storage key is stable and collision-free.

The public surface (save / absolute_path / delete) is deliberately small so
swapping in S3 or MinIO later means writing one new class, not touching routes.
"""

from __future__ import annotations

import hashlib
import shutil
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import BinaryIO

from app.core.config import settings


class StorageError(RuntimeError):
    pass


@dataclass(slots=True)
class StoredFile:
    storage_key: str
    size_bytes: int
    checksum_sha256: str


class LocalStorage:
    def __init__(self, root: Path | None = None) -> None:
        self.root = (root or settings.storage_path).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    # ------------------------------------------------------------------ #
    def _resolve(self, storage_key: str) -> Path:
        """Resolve a key inside the root, refusing traversal outside it."""
        candidate = (self.root / storage_key).resolve()
        if not candidate.is_relative_to(self.root):
            raise StorageError("Illegal storage key: " + repr(storage_key))
        return candidate

    def absolute_path(self, storage_key: str) -> Path:
        path = self._resolve(storage_key)
        if not path.is_file():
            raise StorageError(f"File missing from storage: {storage_key}")
        return path

    # ------------------------------------------------------------------ #
    def save(self, source: BinaryIO, extension: str) -> StoredFile:
        """Stream `source` to disk, returning key + size + checksum.

        Streaming rather than reading into memory keeps a 100 MB upload at a
        roughly constant 1 MB of RSS, and lets us checksum in the same pass.
        """
        now = datetime.now(timezone.utc)
        clean_ext = extension.lstrip(".").lower()
        ext = f".{clean_ext}" if clean_ext else ""
        relative = Path(now.strftime("%Y")) / now.strftime("%m") / f"{uuid.uuid4().hex}{ext}"
        target = self._resolve(relative.as_posix())
        target.parent.mkdir(parents=True, exist_ok=True)

        digest = hashlib.sha256()
        size = 0
        max_bytes = settings.max_upload_bytes

        try:
            with target.open("wb") as out:
                while True:
                    chunk = source.read(1024 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > max_bytes:
                        raise StorageError(
                            f"File exceeds the {settings.MAX_UPLOAD_MB} MB upload limit"
                        )
                    digest.update(chunk)
                    out.write(chunk)
        except Exception:
            target.unlink(missing_ok=True)
            raise

        if size == 0:
            target.unlink(missing_ok=True)
            raise StorageError("File is empty")

        return StoredFile(
            storage_key=relative.as_posix(),
            size_bytes=size,
            checksum_sha256=digest.hexdigest(),
        )

    def delete(self, storage_key: str) -> None:
        try:
            self._resolve(storage_key).unlink(missing_ok=True)
        except StorageError:
            return

    def usage_bytes(self) -> int:
        return sum(f.stat().st_size for f in self.root.rglob("*") if f.is_file())

    def free_space_bytes(self) -> int:
        return shutil.disk_usage(self.root).free


storage = LocalStorage()
