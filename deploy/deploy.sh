#!/usr/bin/env bash
# Deploy or update the app on the server.
#
#   cd /www/wwwroot/biomass
#   bash deploy/deploy.sh            # full: backend deps, migrations, frontend build
#   bash deploy/deploy.sh --backend  # backend only
#   bash deploy/deploy.sh --frontend # frontend only
#
# Safe to re-run. It does NOT restart the API — do that from the aaPanel
# Python Project Manager so the panel keeps ownership of the process.

set -euo pipefail

APP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$APP_ROOT/backend"
FRONTEND="$APP_ROOT/frontend"
VENV="$BACKEND/.venv"

DO_BACKEND=true
DO_FRONTEND=true
case "${1:-}" in
  --backend)  DO_FRONTEND=false ;;
  --frontend) DO_BACKEND=false ;;
  "")         ;;
  *) echo "Unknown option: $1"; exit 2 ;;
esac

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[[ -f "$BACKEND/.env" ]] || fail "$BACKEND/.env is missing. Copy deploy/env.production.example to backend/.env and fill it in."

# --------------------------------------------------------------------------- #
if $DO_BACKEND; then
  log "Backend: virtualenv"
  [[ -d "$VENV" ]] || python3 -m venv "$VENV"
  "$VENV/bin/pip" install --upgrade pip --quiet
  "$VENV/bin/pip" install -r "$BACKEND/requirements.txt" --quiet
  # gunicorn is production-only, so it is not in requirements.txt
  "$VENV/bin/pip" install "gunicorn>=23.0" --quiet

  log "Backend: waiting for Postgres"
  # The check imports the app, so it has to run from inside backend/ whatever
  # directory the script was invoked from.
  cd "$BACKEND"

  db_check() {
    "$VENV/bin/python" - <<'PY'
import sys
sys.path.insert(0, ".")
from sqlalchemy import text

from app.core.runtime import run_async
from app.db.session import engine


async def main():
    async with engine.connect() as c:
        await c.execute(text("SELECT 1"))
    await engine.dispose()


run_async(main())
PY
  }

  for i in $(seq 1 30); do
    if db_check 2>/dev/null; then echo "  reachable"; break; fi
    if [[ $i -eq 30 ]]; then
      # Show what actually went wrong instead of guessing at the cause: an
      # import error and a refused connection look identical when stderr is
      # thrown away.
      echo "  last attempt said:"
      db_check || true
      fail "Could not reach the database from $BACKEND. Check DATABASE_URL in backend/.env (and 'docker ps' if Postgres runs in a container)."
    fi
    sleep 2
  done

  log "Backend: schema"
  if "$VENV/bin/python" -c "
import sys; sys.path.insert(0,'.')
from app.core.runtime import run_async
from app.db.session import engine, AsyncSessionLocal
from sqlalchemy import text
async def m():
    async with engine.connect() as c:
        r = await c.execute(text(\"select to_regclass('public.users')\"))
        print('EXISTS' if r.scalar() else 'MISSING')
    await engine.dispose()
run_async(m())
" | grep -q MISSING; then
    echo "  first run: creating schema + pgvector + bootstrap admin"
    "$VENV/bin/python" -m app.initial_data
  else
    echo "  schema present: applying Alembic migrations"
    "$VENV/bin/alembic" upgrade head
  fi

  log "Backend: document cover thumbnails"
  # Only documents without a cover are touched, so this is cheap after the first run.
  "$VENV/bin/python" -m scripts.manage generate-thumbnails || echo "  (skipped: thumbnail generation failed; see output above)"

  log "Backend: storage directory"
  STORAGE=$("$VENV/bin/python" -c "
import sys; sys.path.insert(0,'.')
from app.core.config import settings; print(settings.storage_path)")
  mkdir -p "$STORAGE"
  echo "  $STORAGE"
  [[ -w "$STORAGE" ]] || fail "Storage directory is not writable by $(whoami)"
fi

# --------------------------------------------------------------------------- #
if $DO_FRONTEND; then
  log "Frontend: build"
  cd "$FRONTEND"
  [[ -f .env.production ]] || fail "frontend/.env.production is missing. Copy deploy/frontend.env.production.example and set VITE_API_URL."
  grep -q '^VITE_API_URL=https\?://' .env.production || fail "VITE_API_URL in frontend/.env.production must be a full origin, e.g. https://api.example.com"

  npm ci --omit=dev --no-audit --no-fund 2>/dev/null || npm install --no-audit --no-fund
  npm run build
  [[ -f dist/index.html ]] || fail "Build produced no dist/index.html"
  echo "  built $(du -sh dist | cut -f1) into $FRONTEND/dist"
fi

log "Done"
cat <<'NEXT'
Next:
  1. Restart the API from aaPanel > Python Project Manager (or: supervisorctl restart biomass-api)
  2. Verify:  curl -s https://api.example.com/health
  3. Open the frontend and sign in.
NEXT
