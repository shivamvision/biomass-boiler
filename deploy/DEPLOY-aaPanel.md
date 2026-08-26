# Deploying to aaPanel

Target setup, matching the choices you made:

| Piece | Where it runs |
| --- | --- |
| PostgreSQL + pgvector | Docker container, bound to `127.0.0.1:5433` |
| FastAPI | aaPanel **Python Project Manager**, gunicorn on `127.0.0.1:8000` |
| React build | Static files served by Nginx from `frontend/dist` |
| `api.example.com` | Nginx reverse proxy → FastAPI |
| `app.example.com` | Nginx static site → the SPA |

Replace `app.example.com` / `api.example.com` with your real subdomains
throughout. Paths assume the app lives at `/www/wwwroot/biomass`.

> **Because the two subdomains are different origins, the browser enforces CORS.**
> `CORS_ORIGINS` in the backend must be exactly the frontend origin, and
> `VITE_API_URL` in the frontend must be exactly the API origin. A trailing
> slash or an `http://` vs `https://` mismatch in either one breaks every
> request with an error that looks like the API is down. This is the single most
> common way this deployment goes wrong.

---

## 0. Prerequisites

In the aaPanel **App Store**, install:

- **Nginx** (any recent version)
- **Docker** — for the pgvector database
- **Python Project Manager** — needs **Python 3.12 or newer**; this project uses
  modern typing syntax and `asyncio.run(loop_factory=…)`
- **Node.js Version Manager** — only if you want to build the frontend on the
  server. You can skip it and build on your PC instead (see step 7).

You also need SSH access as root, and DNS **A records** for both subdomains
pointing at the server's public IP. Set the DNS up first — Let's Encrypt cannot
issue a certificate until the names resolve.

---

## 1. Put the code on the server

```bash
mkdir -p /www/wwwroot/biomass
cd /www/wwwroot/biomass
git clone <your-repo-url> .
```

No repo yet? Zip the project locally **without** `node_modules`, `.venv`,
`backend/storage` and `backend/.env`, then upload and extract it with the
aaPanel File manager.

Create the storage directory now — it must live outside any web root so
uploaded documents can never be fetched directly over HTTP:

```bash
mkdir -p /www/wwwroot/biomass/storage
```

---

## 2. Start PostgreSQL

```bash
cd /www/wwwroot/biomass/deploy
cp .env.example .env
openssl rand -base64 32          # paste as POSTGRES_PASSWORD
nano .env

docker compose -f docker-compose.prod.yml up -d
docker ps                        # biomass_db should be "healthy" after ~20s
```

The container publishes to `127.0.0.1:5433` only, so the database is
unreachable from the internet even if the firewall is wrong.

Confirm pgvector is present:

```bash
docker exec biomass_db psql -U biomass -d biomass -c "SELECT * FROM pg_available_extensions WHERE name='vector';"
```

---

## 3. Configure the backend

```bash
cd /www/wwwroot/biomass
cp deploy/env.production.example backend/.env
python3 -c "import secrets; print(secrets.token_urlsafe(64))"   # SECRET_KEY
nano backend/.env
chmod 600 backend/.env
```

Set at minimum: `SECRET_KEY`, the password inside `DATABASE_URL` (must match
`deploy/.env`), `CORS_ORIGINS=https://app.example.com`,
`STORAGE_DIR=/www/wwwroot/biomass/storage`, and your `ANTHROPIC_API_KEY` +
`VOYAGE_API_KEY`.

Then run the first deploy — it creates the venv, installs dependencies, waits
for Postgres, creates the schema and pgvector extension, and makes the
bootstrap admin:

```bash
bash deploy/deploy.sh --backend
```

Sanity-check it before wiring up any web server:

```bash
cd backend
.venv/bin/python -m scripts.verify_pipeline   # exercises pgvector end to end
.venv/bin/python -m scripts.manage list-users
```

---

## 4. Run the API under aaPanel

**Website → Python project → Add project**

| Field | Value |
| --- | --- |
| Project path | `/www/wwwroot/biomass/backend` |
| Python version | 3.12+ |
| Framework | Python / Custom (**not** Django or Flask) |
| Virtual env | `/www/wwwroot/biomass/backend/.venv` (select the existing one) |
| Startup mode | Custom command |
| Port | `8000` |
| Run user | `www` |

Startup command:

```
/www/wwwroot/biomass/backend/.venv/bin/gunicorn -c /www/wwwroot/biomass/deploy/gunicorn_conf.py app.main:app
```

Leave aaPanel's own "external mapping / domain binding" **off** — Nginx handles
that in the next step, and letting the panel also bind a domain creates two
competing configs for the same port.

Make sure the run user owns what it must write to:

```bash
chown -R www:www /www/wwwroot/biomass/storage /www/wwwroot/biomass/backend
chmod 600 /www/wwwroot/biomass/backend/.env
```

Start the project, then verify locally on the server:

```bash
curl -s http://127.0.0.1:8000/health
# {"status":"ok","environment":"production","database":"ok","ai":{...}}
```

If that fails, read the log from the panel's **Log** button before touching
Nginx — almost every failure here is a wrong `DATABASE_URL` or an unwritable
`STORAGE_DIR`.

> No event-loop problem on Linux: the Windows `ProactorEventLoop` issue that
> forces `python run.py` locally does not exist here, because Linux already
> defaults to a Selector loop. `run.py` still works and is handy for debugging.

---

## 5. `api.example.com`

**Website → Add site**

- Domain: `api.example.com`
- No database, no FTP
- PHP version: **Pure static / no PHP**

Then **Settings → Config file** and paste the contents of
`deploy/nginx-api.conf` inside the existing `server { … }` block, replacing
aaPanel's default `location /` if one is present.

Then **Settings → SSL → Let's Encrypt**, issue the certificate, and turn on
**Force HTTPS**.

```bash
curl -s https://api.example.com/health
```

---

## 6. Build the frontend

```bash
cd /www/wwwroot/biomass/frontend
cp ../deploy/frontend.env.production.example .env.production
nano .env.production          # VITE_API_URL=https://api.example.com
```

`VITE_API_URL` is compiled into the JavaScript at build time, not read at
runtime — change it later and you must rebuild.

```bash
cd /www/wwwroot/biomass
bash deploy/deploy.sh --frontend
```

**No Node on the server?** Build on your PC instead:

```bash
cd frontend
# create .env.production with the production VITE_API_URL first
npm run build
```

then upload `frontend/dist/` to `/www/wwwroot/biomass/frontend/dist/`.

---

## 7. `app.example.com`

**Website → Add site**

- Domain: `app.example.com`
- Document root: `/www/wwwroot/biomass/frontend/dist`
- PHP version: **Pure static / no PHP**

**Settings → Config file**: paste `deploy/nginx-app.conf` inside the
`server { … }` block. The `try_files $uri $uri/ /index.html;` line is what
makes React Router work — without it, refreshing on `/documents/abc` returns a
404 from Nginx.

Issue SSL via Let's Encrypt and enable **Force HTTPS**.

---

## 8. First sign-in

Open `https://app.example.com` and sign in with the `FIRST_ADMIN_*` credentials
from `backend/.env`. You will be forced to set a new password immediately.

Then remove the bootstrap password from the env file so it isn't sitting on
disk, and create real accounts from **Users** in the UI.

Locked out later? Over SSH:

```bash
cd /www/wwwroot/biomass/backend
.venv/bin/python -m scripts.manage reset-password --email you@example.com
```

---

## 9. Lock it down

**Security → Firewall**: allow only `80`, `443`, and your SSH port. Ports
`8000` and `5433` must **not** be open — they are bound to loopback, and
opening them would expose the API and database directly.

```bash
# should show 127.0.0.1, never 0.0.0.0
ss -tlnp | grep -E ':(8000|5433)'
```

Also: change the aaPanel default panel port and admin path, and enable 2FA on
the panel itself.

---

## 10. Back up

Two things must be backed up **together** — they are not independently useful.
The vectors can be rebuilt from the files, but the files cannot be rebuilt from
anything.

```bash
#!/usr/bin/env bash
# /root/backup-biomass.sh
set -euo pipefail
DEST=/www/backup/biomass
STAMP=$(date +%F-%H%M)
mkdir -p "$DEST"

docker exec biomass_db pg_dump -U biomass -d biomass -Fc > "$DEST/db-$STAMP.dump"
tar czf "$DEST/storage-$STAMP.tar.gz" -C /www/wwwroot/biomass storage
cp /www/wwwroot/biomass/backend/.env "$DEST/env-$STAMP.bak"   # holds SECRET_KEY

find "$DEST" -type f -mtime +14 -delete
```

`chmod +x` it and add it to **Cron** in aaPanel, daily. Test a restore once —
an untested backup is a guess.

> Keep `SECRET_KEY` with the backup. Restoring the database with a different
> `SECRET_KEY` signs every user out (tokens become unverifiable), which is
> survivable but alarming during an incident.

---

## 11. Updating

```bash
cd /www/wwwroot/biomass
git pull
bash deploy/deploy.sh
```

Then **restart the project** from the Python Project Manager. `deploy.sh`
deliberately does not restart it, so the panel stays the owner of the process.

The script applies Alembic migrations automatically when the schema already
exists. Take a database dump before deploying a migration you have not tested.

---

## Troubleshooting

**Every request fails with a CORS error in the browser console.**
`CORS_ORIGINS` must be exactly `https://app.example.com` — no trailing slash,
matching scheme. Check what the server actually loaded:

```bash
curl -s -I -X OPTIONS https://api.example.com/api/v1/auth/login \
  -H "Origin: https://app.example.com" \
  -H "Access-Control-Request-Method: POST" | grep -i access-control-allow-origin
```

No header back means the origin didn't match. Restart the API after editing
`.env` — it is read once at startup.

**The site loads but every API call goes to the wrong host.** `VITE_API_URL`
was wrong or missing at build time. Fix `frontend/.env.production` and rebuild;
editing files in `dist/` achieves nothing.

**Refreshing a deep link gives 404.** The `try_files … /index.html` block is
missing from the frontend site config.

**Uploads fail at ~1 MB with 413.** Nginx's default `client_max_body_size`.
`nginx-api.conf` sets `120m`; confirm it is inside the right `server` block and
is at least `MAX_UPLOAD_MB` plus overhead.

**Documents sit at "Queued" forever.** The API process is not running, or its
ingestion worker died. Check the panel log for `Ingestion worker started`. The
queue is durable — anything pending is picked up within 20 seconds of a
restart, and rows stuck in `processing` for over 30 minutes are automatically
requeued.

**Documents go to "Failed" with a provider error.** Read the message on the
document detail page — it is the provider's own text. Usually a missing or
wrong `ANTHROPIC_API_KEY` / `VOYAGE_API_KEY`, or a rate limit. Fix and press
**Re-index**.

**`503` from Nginx.** The API is down. `curl http://127.0.0.1:8000/health` on
the server, then read the Python project log.

---

## If you ever switch the embedding provider

Vectors from different models are not comparable, so search silently returns
nonsense rather than erroring. After changing `AI_PROFILE` or
`VOYAGE_EMBED_MODEL`, re-index everything:

```bash
cd /www/wwwroot/biomass/backend
.venv/bin/python - <<'PY'
from app.core.runtime import run_async
from app.db.session import AsyncSessionLocal, engine
from app.models.document import Document, DocumentStatus
from sqlalchemy import update

async def main():
    async with AsyncSessionLocal() as db:
        await db.execute(update(Document).values(status=DocumentStatus.PENDING))
        await db.commit()
    await engine.dispose()
    print("All documents queued for re-indexing.")
run_async(main())
PY
```

The running worker picks them up automatically, three at a time per gunicorn
worker. Watch progress on the dashboard.
