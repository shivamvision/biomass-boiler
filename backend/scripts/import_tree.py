"""Import a folder of documents into the Document Centre, keeping its structure.

Point it at a directory (for example a OneDrive folder downloaded as a zip and
extracted) and every subdirectory becomes a folder, nested the same way, and
every supported file inside is uploaded into the matching folder.

    cd backend
    .venv/Scripts/python.exe -m scripts.import_tree "C:/path/to/OneDrive export" \
        --api https://apibiomassbioler.visionvivante.com --email admin@example.com

    # Try it first without changing anything:
    .venv/Scripts/python.exe -m scripts.import_tree "C:/path/to/export" --api ... --dry-run

The password is asked for interactively, or read from BIOMASS_PASSWORD so it
never appears in a shell history. Re-running is safe: folders are matched by
name and the server rejects a file whose content is already indexed.

Options:
  --into "Boiler Manuals/HERZ"  put the tree under an existing folder path
                                instead of the top level (created if missing)
  --category installation       category slug for every file (default: let
                                the server decide: images -> Image, else Other)

Files sitting directly in the root directory go into the target folder itself
(the top level unless --into is given). Directories with no importable file
anywhere beneath them are left out, so the library gets no empty folders;
pass --keep-empty to mirror them anyway.
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

import httpx

SKIP_FILES = {"desktop.ini", "thumbs.db", ".ds_store"}
SKIP_PREFIXES = ("~$", "._")
TIMEOUT = httpx.Timeout(300.0, connect=30.0)


class Importer:
    def __init__(self, api: str, token: str, *, dry_run: bool, category: str | None, keep_empty: bool = False):
        self.client = httpx.Client(
            base_url=api.rstrip("/") + "/api/v1",
            headers={"Authorization": f"Bearer {token}"},
            timeout=TIMEOUT,
        )
        self.dry_run = dry_run
        self.category = category
        self.keep_empty = keep_empty
        self.folders: list[dict] = self._get("/collections")
        self.supported = set(self._get("/documents/supported-types"))
        self.uploaded = 0
        self.skipped = 0
        self.failed: list[tuple[str, str]] = []
        self.created_folders = 0
        self.empty_dirs = 0

    # ----------------------------------------------------------------- http
    def _get(self, path: str, **params):
        response = self.client.get(path, params=params or None)
        response.raise_for_status()
        return response.json()

    # -------------------------------------------------------------- folders
    def find_folder(self, name: str, parent_id: str | None) -> dict | None:
        for folder in self.folders:
            if folder["parent_id"] == parent_id and folder["name"].lower() == name.lower():
                return folder
        return None

    def ensure_folder(self, name: str, parent_id: str | None) -> str | None:
        """Return the id of the folder `name` under `parent_id`, creating it if needed."""
        existing = self.find_folder(name, parent_id)
        if existing:
            return existing["id"]
        self.created_folders += 1
        if self.dry_run:
            # A fake id so children can still be resolved during the dry run.
            fake = {"id": f"dry-{len(self.folders)}", "name": name, "parent_id": parent_id}
            self.folders.append(fake)
            return fake["id"]
        response = self.client.post(
            "/collections", json={"name": name, "parent_id": parent_id, "color": "slate"}
        )
        response.raise_for_status()
        folder = response.json()
        self.folders.append(folder)
        return folder["id"]

    def ensure_path(self, path: str | None) -> str | None:
        """'Boiler Manuals/HERZ' -> id of HERZ, creating the chain if needed."""
        parent: str | None = None
        for part in [p.strip() for p in (path or "").replace("\\", "/").split("/") if p.strip()]:
            parent = self.ensure_folder(part, parent)
        return parent

    # ---------------------------------------------------------------- files
    def importable(self, file: Path) -> bool:
        if file.name.lower() in SKIP_FILES or file.name.startswith(SKIP_PREFIXES):
            return False
        return file.suffix.lstrip(".").lower() in self.supported

    def has_importable_files(self, directory: Path) -> bool:
        return any(p.is_file() and self.importable(p) for p in directory.rglob("*"))

    def upload(self, file: Path, folder_id: str | None, label: str) -> None:
        extension = file.suffix.lstrip(".").lower()
        if file.name.lower() in SKIP_FILES or file.name.startswith(SKIP_PREFIXES):
            return
        if extension not in self.supported:
            self.skipped += 1
            print(f"  skip    {label}  (.{extension or '?'} not supported)")
            return
        if self.dry_run:
            self.uploaded += 1
            print(f"  upload  {label}")
            return

        data: dict[str, str] = {}
        if folder_id:
            data["collection_id"] = folder_id
        if self.category:
            data["category"] = self.category
        with file.open("rb") as handle:
            response = self.client.post(
                "/documents/upload", data=data, files=[("files", (file.name, handle))]
            )
        if response.status_code >= 400:
            detail = response.json().get("detail", response.text) if response.content else ""
            self.failed.append((label, str(detail)))
            print(f"  FAILED  {label}  ({detail})")
            return
        result = response.json()["results"][0]
        if result["ok"]:
            self.uploaded += 1
            print(f"  upload  {label}")
        elif "already indexed" in (result.get("error") or ""):
            self.skipped += 1
            print(f"  exists  {label}")
        else:
            self.failed.append((label, result.get("error") or "unknown error"))
            print(f"  FAILED  {label}  ({result.get('error')})")

    def walk(self, directory: Path, folder_id: str | None, rel: str = "") -> None:
        entries = sorted(directory.iterdir(), key=lambda p: (p.is_file(), p.name.lower()))
        for entry in entries:
            if entry.name.startswith(".") and entry.is_dir():
                continue
            label = f"{rel}/{entry.name}" if rel else entry.name
            if entry.is_dir():
                if not self.keep_empty and not self.has_importable_files(entry):
                    self.empty_dirs += 1
                    print(f"empty   {label}/  (no importable files, not created)")
                    continue
                print(f"folder  {label}/")
                child_id = self.ensure_folder(entry.name, folder_id)
                self.walk(entry, child_id, label)
            elif entry.is_file():
                self.upload(entry, folder_id, label)


def login(api: str, email: str, password: str) -> str:
    response = httpx.post(
        api.rstrip("/") + "/api/v1/auth/login",
        json={"email": email, "password": password},
        timeout=TIMEOUT,
    )
    if response.status_code != 200:
        detail = response.json().get("detail", response.text) if response.content else ""
        sys.exit(f"Login failed ({response.status_code}): {detail}")
    return response.json()["access_token"]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", help="Directory to import (its subdirectories become folders)")
    parser.add_argument("--api", default=os.environ.get("BIOMASS_API", "http://127.0.0.1:8000"), help="API origin, no /api suffix")
    parser.add_argument("--email", default=os.environ.get("BIOMASS_EMAIL"), help="Administrator email (or BIOMASS_EMAIL)")
    parser.add_argument("--into", default=None, help="Existing folder path to import under, e.g. 'Boiler Manuals/HERZ'")
    parser.add_argument("--category", default=None, help="Category slug for every uploaded file")
    parser.add_argument("--dry-run", action="store_true", help="Show what would happen; change nothing")
    parser.add_argument("--keep-empty", action="store_true", help="Also create folders that hold no importable file")
    args = parser.parse_args()

    root = Path(args.root).expanduser()
    if not root.is_dir():
        sys.exit(f"Not a directory: {root}")
    email = args.email or input("Administrator email: ").strip()
    password = os.environ.get("BIOMASS_PASSWORD") or getpass.getpass("Password: ")

    token = login(args.api, email, password)
    importer = Importer(args.api, token, dry_run=args.dry_run, category=args.category, keep_empty=args.keep_empty)

    print(f"{'DRY RUN: ' if args.dry_run else ''}importing {root} -> {args.api}"
          + (f" under '{args.into}'" if args.into else " at the top level"))
    target = importer.ensure_path(args.into)
    importer.walk(root, target)

    print()
    print(f"folders created: {importer.created_folders}")
    if importer.empty_dirs:
        print(f"folders left out: {importer.empty_dirs}  (no importable files; use --keep-empty to create them)")
    print(f"files uploaded:  {importer.uploaded}")
    print(f"files skipped:   {importer.skipped}  (unsupported type or already indexed)")
    if importer.failed:
        print(f"files FAILED:    {len(importer.failed)}")
        for label, error in importer.failed:
            print(f"  - {label}: {error}")
        sys.exit(1)
    if not args.dry_run and importer.uploaded:
        print("Text extraction and embedding continue on the server in the background.")


if __name__ == "__main__":
    main()
