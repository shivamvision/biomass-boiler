# Biomass Boiler — Document Intelligence Platform

Admin panel and document centre for biomass boiler operations: user management,
bulk document upload, automatic text extraction and chunking, vector embedding
into Postgres/pgvector, semantic search, and grounded question answering.

```
biomass-bioler/
├── docker-compose.yml        Postgres 17 + pgvector
├── backend/                  FastAPI (Python 3.12+)
│   ├── app/
│   │   ├── ai/               Provider abstraction (Gemini / Claude / Voyage)
│   │   ├── api/v1/           Routes: auth, users, collections, documents, search, stats
│   │   ├── core/             Config, security, runtime
│   │   ├── db/               Engine + session
│   │   ├── models/           SQLAlchemy ORM
│   │   ├── schemas/          Pydantic request/response models
│   │   └── services/         Storage, extraction, chunking, ingestion, search
│   ├── scripts/              Offline self-test
│   ├── alembic/              Migrations
│   └── storage/              Uploaded files (gitignored)
└── frontend/                 Vite + React 18 + TypeScript + Tailwind v4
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

---

## AI providers

Anthropic does not offer an embeddings endpoint, so **embeddings and chat are
two independent providers**, each selected by the single `AI_PROFILE` switch:

| `AI_PROFILE` | Embeddings | Chat / answers |
| --- | --- | --- |
| `gemini` (testing) | `gemini-embedding-001` | `gemini-2.5-pro` |
| `production` (live) | Voyage `voyage-3-large` | `claude-opus-5` |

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
- Two roles. `admin` manages users, collections and all documents; `user` can
  upload, browse, search, and modify their own uploads.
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
| GET | `/api/v1/auth/me` | Current user |
| POST | `/api/v1/auth/change-password` | Revokes all sessions |
| GET/POST | `/api/v1/users` | List (search, filter, paginate) / create — admin |
| GET/PATCH/DELETE | `/api/v1/users/{id}` | Admin |
| POST | `/api/v1/users/{id}/reset-password` | Returns a one-time temp password — admin |
| GET/POST | `/api/v1/collections` | |
| PATCH/DELETE | `/api/v1/collections/{id}` | Deleting moves documents to Unfiled |
| GET | `/api/v1/documents` | search, status, collection, uploader, extension, tag, sort |
| POST | `/api/v1/documents/upload` | Multi-file multipart |
| GET | `/api/v1/documents/tags` | Distinct tags |
| GET | `/api/v1/documents/supported-types` | |
| GET/PATCH/DELETE | `/api/v1/documents/{id}` | |
| GET | `/api/v1/documents/{id}/download` | |
| GET | `/api/v1/documents/{id}/chunks` | Paginated |
| GET | `/api/v1/documents/{id}/similar` | Nearest neighbours |
| POST | `/api/v1/documents/{id}/reprocess` | Re-index |
| POST | `/api/v1/documents/bulk-delete` | Admin |
| POST | `/api/v1/search` | Semantic search over chunks |
| POST | `/api/v1/ask` | Grounded answer with numbered citations |
| GET | `/api/v1/ai/providers` | Active provider configuration |
| GET | `/api/v1/stats`, `/stats/recent-documents`, `/stats/storage` | Dashboard |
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
