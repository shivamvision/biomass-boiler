# Biomass Boiler — Document Intelligence Platform

Admin panel and document centre for biomass boiler operations: user management,
bulk document upload, automatic text extraction and chunking, vector embedding
into Postgres/pgvector, semantic search, and grounded question answering.

```
biomass-bioler/
├── docker-compose.yml        Postgres 17 + pgvector
├── backend/                  FastAPI (Python 3.12+)
│   ├── app/
│   │   ├── ai/               Provider abstraction (Gemini / Claude / Voyage / OpenAI-compatible)
│   │   ├── api/v1/           Routes: auth, users, collections, documents, search, stats
│   │   ├── core/             Config, security, runtime
│   │   ├── db/               Engine + session
│   │   ├── models/           SQLAlchemy ORM
│   │   ├── schemas/          Pydantic request/response models
│   │   └── services/         Storage, extraction, chunking, ingestion, search
│   ├── scripts/              manage.py (admin tasks), import_tree.py (bulk import), self-test
│   ├── alembic/              Migrations
│   └── storage/              Uploaded files (gitignored)
├── frontend/                 Admin panel: Vite + React 18 + TypeScript + Tailwind v4
└── mobile/                   Field app: Expo SDK 57 + React Native (see mobile/README.md)
```

---

## Quick start

### 1. Database

```bash
docker compose up -d
```

Postgres listens on **localhost:5433** (not 5432, to avoid clashing with any
local Postgres). The image is `pgvector/pgvector:pg17`.

### 2. Backend

```bash
cd backend
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt   # Windows
# source .venv/bin/activate && pip install -r requirements.txt  # macOS/Linux

cp .env.example .env          # then edit — at minimum set SECRET_KEY
python -c "import secrets; print(secrets.token_urlsafe(64))"   # SECRET_KEY value

python -m app.initial_data    # creates schema + pgvector + first admin
python run.py                 # http://127.0.0.1:8000  (docs at /docs)
```

### How to start the server (Windows)

| Command | Works? |
| --- | --- |
| `python run.py` | Yes — recommended, auto-reloads when `DEBUG=true` |
| `python run.py --no-reload` | Yes — no file watching |
| `uvicorn app.main:app --reload` | Yes |
| `uvicorn app.main:app` | **No — refuses to start** |

Plain `uvicorn app.main:app` fails because psycopg's async driver cannot run on
Windows' default ProactorEventLoop. `--reload` happens to work because uvicorn
runs reload workers in a subprocess, which it puts on a Selector loop.

This cannot be fixed from inside the app: uvicorn 0.36+ creates its loop with
`asyncio.run(..., loop_factory=...)` chosen from its own config before any
project code is imported. So instead, startup asserts the loop is usable
(`assert_compatible_loop` in `app/core/runtime.py`) and aborts with these
instructions — otherwise the server would start cleanly and then 500 on every
single database query, which looks like a database outage rather than a launch
mistake.

On Linux and macOS the default loop is already Selector-based, so every command
above works and the assertion is a no-op.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                   # http://127.0.0.1:5174
```

Port **5174**, not Vite's default 5173 — that one is often already in use
(this machine has a Laravel dev server on it). `strictPort` makes a clash fail
loudly. In development Vite proxies `/api` to the backend, so there is no CORS
involved; for production builds set `VITE_API_URL` to the API origin.

Sign in with `FIRST_ADMIN_EMAIL` / `FIRST_ADMIN_PASSWORD` from your `.env`. The
account is flagged `must_change_password`, so the first thing it does is force
a password change.

The web app has two panels, chosen by role at sign-in:

- **Admins** get the admin panel (`src/pages`, `src/components/layout/AppShell.tsx`):
  Document Centre, issues, boiler models, AI knowledge, users and settings.
- **Technicians** get the technician panel (`src/tech`): the mobile app's
  sections on the web — Home, AI Assistant, Diagnose, Add Issue, My Issues,
  Documents, Boiler Models, Favorites, Quick Search, Notifications, Profile
  (personal details, address, my boilers, notifications, password, language)
  and Help & Support. It has no admin tools.

### 4. Mobile app

```bash
cd backend && python run.py --host 0.0.0.0   # reachable from a phone on the LAN
cd mobile && npm install && npx expo start    # scan the QR code with Expo Go
```

See [mobile/README.md](mobile/README.md) for configuration and how offline works.

### Bulk-importing a folder of documents

To load an existing document library (for example a OneDrive folder downloaded
as a zip and extracted), point the importer at the directory. Every
subdirectory becomes a folder with the same nesting, and every supported file
is uploaded into the matching folder:

```bash
cd backend
.venv/Scripts/python.exe -m scripts.import_tree "C:/path/to/extracted folder" \
    --api https://api.example.com --email admin@example.com --dry-run   # preview
.venv/Scripts/python.exe -m scripts.import_tree "C:/path/to/extracted folder" \
    --api https://api.example.com --email admin@example.com             # import
```

The password is prompted for (or read from `BIOMASS_PASSWORD`). Add
`--into "Boiler Manuals"` to import beneath an existing folder, and
`--category installation` to file every document under one category.
Re-running is safe: folders are matched by name and files whose content is
already indexed are skipped.

### Scanned PDFs (OCR)

PDF pages with no text layer are rendered and read with Tesseract, in the
languages listed in `OCR_LANGUAGES` (default Italian, German, English).
Tesseract is a system program, not a Python package, so install it on the API
server once:

```bash
sudo apt install tesseract-ocr tesseract-ocr-ita tesseract-ocr-deu   # English is included
tesseract --list-langs                                               # should list deu, eng, ita
```

On Windows, install it from the UB Mannheim build and set `TESSERACT_CMD` to
`tesseract.exe`. Without Tesseract, scanned PDFs fail with a message saying so;
press "Re-index all failed" after installing it. `OCR_MAX_PAGES` caps how many
scanned pages one document may OCR.

### Upgrading an existing database

Boiler models, document categories, issues and AI conversations arrived after
the first release. On a database that already exists, apply them with:

```bash
cd backend
alembic upgrade head
```

The migrations check what is already present, so they are also safe on a database
built by `python -m app.initial_data` (which `deploy.sh` does on first run).

Revision `20261216_0006` turns collections into a folder tree (`parent_id`).
Existing collections become top-level folders; nothing moves.

Revision `20260917_0003` renames document categories to the mobile design's
filters: `installation_manual` and `assembly_guide` become `installation`,
`technical_bulletin` becomes `service_manual`. Review re-categorised documents
in the Document Centre afterwards.

Revision `20261015_0004` turns document categories, fault types and boiler
categories into admin-managed tables, seeded with sensible defaults (including
Technical Manual, Service Bulletin and Parts Image), and adds document version
history. Categories are edited under **Settings → Lists** in the admin panel.

Documents indexed before cover thumbnails existed get them with:

```bash
python -m scripts.manage generate-thumbnails
```

---

## AI providers

Anthropic does not offer an embeddings endpoint, so **embeddings and chat are
two independent providers**, each selected by the single `AI_PROFILE` switch:

| `AI_PROFILE` | Embeddings | Chat / answers |
| --- | --- | --- |
| `gemini` (testing) | `gemini-embedding-001` | `gemini-2.5-pro` |
| `production` (live) | Voyage `voyage-3-large` | `claude-opus-5` |
| `local` (self-hosted) | `qwen3-embedding:0.6b` | `qwen-qwen3-32b-instruct` |

The `local` profile talks to any OpenAI-compatible server through the
`LOCAL_AI_*` settings: the ModelGateway in front of the GPU server, or vLLM,
Ollama or LiteLLM directly. Nothing leaves your network and there is no
per-token cost. Qwen3-Embedding-0.6B returns 1024-wide vectors natively; a
wider Matryoshka model is truncated and renormalised to fit. If the gateway
enforces a tokens-per-minute limit, set `LOCAL_AI_TOKENS_PER_MINUTE` to that
limit divided by the number of API processes and the indexer paces itself
under it; interrupted documents resume from the last embedded chunk either way.

Voyage AI is Anthropic's recommended embedding partner, which is why it pairs
with Claude on the live profile. Both embedding models are asked for
`EMBEDDING_DIM = 1024`, a dimension both support natively — so the pgvector
column has one fixed width and you can switch profiles without a migration.

The Claude provider enables server-side fallback
(`server-side-fallback-2026-07-01` + `fallbacks: "default"`) so a safety
refusal is routed to a fallback model rather than surfacing as a dead end, and
uses adaptive thinking. Remove those in `app/ai/claude.py` if you don't want them.

Adding a provider means writing one class against `EmbeddingProvider` or
`ChatProvider` in `app/ai/base.py` and registering it in `app/ai/factory.py`.
Nothing else in the codebase imports a concrete provider.

> **Switching embedding providers invalidates every stored vector.** Vectors from
> different models are not comparable. After a switch, re-index the corpus via
> `POST /documents/{id}/reprocess`.

---

## The ingestion pipeline

`upload → store → extract → chunk → embed → pgvector`

1. **Store** — streamed to `storage/<yyyy>/<mm>/<uuid><ext>`, SHA-256 checksummed
   in the same pass. Identical content is rejected as a duplicate. Constant
   memory regardless of file size.
2. **Extract** — PDF (pypdf), DOCX, XLSX, CSV, HTML, TXT, MD, JSON. A scanned
   PDF with no text layer fails with an explicit "needs OCR" message rather than
   indexing an empty document.
3. **Chunk** — recursive character splitting (paragraph → line → sentence → word)
   at `CHUNK_SIZE` with `CHUNK_OVERLAP`, preserving page numbers for citations.
4. **Embed** — batched through the active provider.
5. **Store vectors** — `document_chunks.embedding vector(1024)` with an HNSW
   index (`vector_cosine_ops`, m=16, ef_construction=64).

Processing runs as a FastAPI background task behind a semaphore
(`MAX_CONCURRENT_INGESTS = 3`) so a 50-file upload cannot exhaust the connection
pool or the provider rate limit. Documents left mid-flight by a restart are
requeued at startup. When you outgrow in-process tasks, `process_document` takes
only a document UUID — move it to Celery/ARQ without touching the routes.

---

## Verifying without API keys

```bash
cd backend
python -m scripts.verify_pipeline
```

Substitutes a deterministic hashing embedder and runs the real code path —
extract, chunk, embed, insert, cosine search — so you can confirm the database,
pgvector, HNSW index and storage layer are correct before spending a token.
The vectors it writes are not semantically meaningful; re-index with a real
provider afterwards.

---

## Auth model

- Argon2id password hashing, with transparent rehash on login when parameters change.
- Short-lived JWT access tokens plus opaque refresh tokens. Only the SHA-256
  digest of a refresh token is stored.
- Refresh **rotates**: presenting a token burns it and issues a new pair, so a
  stolen token is single-use.
- Changing or resetting a password revokes every outstanding session.
- Two roles. `admin` manages users, folders, boiler models, lists and all
  documents. `user` (a technician) reads the library and boiler models, asks the
  AI assistant, and raises and works their own cases — the same things the
  mobile app offers. Technicians cannot upload, edit, move, re-index, replace or
  delete documents; the API refuses those with 403.
- Guards prevent removing the last active administrator, and prevent an admin
  from disabling, demoting or deleting their own account.
- Deleting a user never deletes their documents — `uploaded_by_id` is
  `ON DELETE SET NULL`, so the knowledge base survives staff turnover.

`.local`, `.internal` and similar intranet email domains are permitted
(`app/core/email_compat.py`); `example`, `invalid` and `test` stay blocked.

---

## API

Interactive docs at `http://127.0.0.1:8000/docs`.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/v1/auth/login` | Returns access + refresh + user |
| POST | `/api/v1/auth/refresh` | Rotates the refresh token |
| POST | `/api/v1/auth/logout` | Revokes one refresh token |
| GET/PATCH | `/api/v1/auth/me` | Current user / update name, phone, company, address, language (`en`, `it`), notification preferences |
| GET | `/api/v1/me/favorites`, `/me/favorites/ids` | Favorite documents and boiler models |
| PUT/DELETE | `/api/v1/me/favorites/documents/{id}`, `/me/favorites/boiler-models/{id}` | Add / remove a favorite |
| GET/POST | `/api/v1/me/boilers` | Boilers the user looks after (model, serial, site) |
| PATCH/DELETE | `/api/v1/me/boilers/{id}` | |
| GET/PUT | `/api/v1/support` | Help & Support contact details (GET is public, PUT admin) |
| POST | `/api/v1/auth/forgot-password` | Emails a 6-digit code; same response whether or not the account exists |
| POST | `/api/v1/auth/reset-password` | Email + code + new password; revokes all sessions |
| POST | `/api/v1/auth/change-password` | Revokes all sessions |
| GET/POST | `/api/v1/users` | List (search, filter, paginate) / create — admin |
| GET/PATCH/DELETE | `/api/v1/users/{id}` | Admin |
| POST | `/api/v1/users/{id}/reset-password` | Returns a one-time temp password — admin |
| GET/POST | `/api/v1/collections` | Folder tree as a flat list with `parent_id`, direct and subtree document counts; create with optional `parent_id` |
| GET | `/api/v1/collections/{id}` | One folder with its breadcrumb `ancestors` and `children` |
| PATCH/DELETE | `/api/v1/collections/{id}` | Rename, recolour or move (`parent_id`; cycles rejected). Deleting moves its documents and subfolders up to the parent |
| POST | `/api/v1/documents/move` | File documents into a folder (`collection_id` null = top level) — admin |
| GET | `/api/v1/documents` | search, status, folder (`collection_id`, `include_subfolders`, `unfiled`), uploader, extension, tag, sort |
| POST | `/api/v1/documents/upload` | Multi-file multipart — admin |
| GET | `/api/v1/documents/tags` | Distinct tags |
| GET | `/api/v1/documents/supported-types` | |
| GET | `/api/v1/documents/categories` | Library shelves with counts, icon and colour |
| GET/POST | `/api/v1/document-categories`, `/fault-types`, `/boiler-categories` | Admin-managed lists (read: any user, write: admin) |
| PATCH/DELETE | `/api/v1/document-categories/{id}` etc. | Deleting a document category moves its documents to Other |
| GET/POST | `/api/v1/documents/{id}/versions` | Version history / upload a replacement file (admin) |
| GET | `/api/v1/documents/{id}/versions/{version_id}/download` | A superseded file |
| POST | `/api/v1/documents/reindex-all` | Requeue every document — admin |
| POST | `/api/v1/documents/reindex-failed` | Requeue every failed document, library-wide or under `?collection_id=`; also requeues documents stalled in processing — admin |
| POST | `/api/v1/documents/bulk-reprocess` | Requeue the given `document_ids` — admin |
| GET | `/api/v1/documents/status-counts` | Documents per indexing state (library-wide or under `?collection_id=`), plus whether indexing is stopped |
| POST | `/api/v1/documents/indexing/pause`, `/indexing/resume` | Stop / resume the ingestion worker in every API process; queued documents keep their place — admin |
| GET | `/api/v1/documents/recently-viewed` | Current user's recently opened documents |
| GET/PATCH/DELETE | `/api/v1/documents/{id}` | PATCH and DELETE: admin |
| POST | `/api/v1/documents/{id}/view` | Record an open (mobile) |
| GET | `/api/v1/documents/{id}/download` | |
| GET | `/api/v1/documents/{id}/thumbnail` | WebP cover (PDF page 1 or the image) |
| GET | `/api/v1/documents/{id}/chunks` | Paginated |
| GET | `/api/v1/documents/{id}/similar` | Nearest neighbours |
| POST | `/api/v1/documents/{id}/reprocess` | Re-index (also allowed for a document stalled in processing for over 30 min) — admin |
| POST | `/api/v1/documents/bulk-delete` | Admin |
| GET | `/api/v1/boiler-models`, `/boiler-models/fuel-types` | Search, paginate; non-admins see active models |
| GET | `/api/v1/boiler-models/{id}` | With per-category document counts, features, specifications |
| GET/PUT/DELETE | `/api/v1/boiler-models/{id}/image` | Product photo (PUT/DELETE admin; stored as WebP, max 1400 px) |
| POST/PATCH/DELETE | `/api/v1/boiler-models[/{id}]` | Admin |
| GET/POST | `/api/v1/issues` | Cases (`HS-2026-00042`); non-admins see only their own. Create accepts `conversation_ids` / `document_ids` from a prior diagnosis |
| GET/PATCH/DELETE | `/api/v1/issues/{id}` | Delete is admin-only |
| POST | `/api/v1/issues/bulk-delete` | Delete the given `issue_ids`; linked conversations are kept — admin |
| POST/DELETE | `/api/v1/issues/{id}/documents[/{document_id}]` | Documents consulted for an issue |
| GET/POST | `/api/v1/conversations` | AI assistant threads, optionally tied to an issue / model |
| GET/PATCH/DELETE | `/api/v1/conversations/{id}` | Detail with messages / rename or link to a case / delete |
| GET | `/api/v1/notifications`, `/notifications/unread-count` | Bell; text rendered in the user's language |
| POST | `/api/v1/notifications/{id}/read`, `/notifications/read-all` | |
| POST | `/api/v1/conversations/{id}/messages` | Ask; returns the question and cited answer |
| GET | `/api/v1/search/quick` | Keyword lookup over models, document titles and own cases; splits scanned barcode/QR payloads |
| POST | `/api/v1/search` | Semantic search over chunks |
| POST | `/api/v1/ask` | Grounded answer with numbered citations |
| GET | `/api/v1/ai/providers` | Active provider configuration |
| GET | `/api/v1/stats`, `/stats/recent-documents`, `/stats/storage`, `/stats/issues` | Dashboard |
| GET | `/api/v1/stats/faults` | Most common faults (admin), with a day window and model filter |
| GET | `/api/v1/stats/knowledge` | What the AI can answer from: indexing state, coverage, failures — admin |
| GET | `/health` | Liveness + DB + provider config |

---

## Migrations

`python -m app.initial_data` creates the schema directly and is fine for the
first install. For every change after that, use Alembic:

```bash
cd backend
alembic revision --autogenerate -m "describe the change"
alembic upgrade head
```

`alembic/env.py` reads `DATABASE_URL` from settings and imports every model, and
the migration template already imports `pgvector.sqlalchemy` so vector columns
autogenerate correctly.

---

## Before going to production

- [ ] Generate a real `SECRET_KEY`; set `ENVIRONMENT=production`, `DEBUG=false`.
- [ ] Change the bootstrap admin password (the app forces this on first sign-in).
- [ ] Set `AI_PROFILE=production` and supply `ANTHROPIC_API_KEY` + `VOYAGE_API_KEY`.
- [ ] Put the API behind TLS and set `CORS_ORIGINS` to the real frontend origin.
- [ ] Move background ingestion to a worker (Celery/ARQ) and add a queue.
- [ ] Back up both Postgres **and** `backend/storage/` — the vectors are
      reproducible from the files, but the files are not reproducible from anything.
- [ ] Add rate limiting on `/auth/login`, `/search` and `/ask`.
- [ ] Consider S3/MinIO instead of local disk if you run more than one API node —
      replace `LocalStorage` in `app/services/storage.py`; the interface is three methods.
- [ ] Add OCR (e.g. Tesseract) if scanned PDFs are in scope; they are currently rejected.
