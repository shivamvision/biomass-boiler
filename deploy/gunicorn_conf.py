"""Gunicorn config for the FastAPI app.

    cd /www/wwwroot/biomass/backend
    ../.venv/bin/gunicorn -c ../deploy/gunicorn_conf.py app.main:app

Uses Uvicorn workers, so this is still an ASGI server — gunicorn only supplies
process supervision, graceful reloads and worker recycling.
"""

import multiprocessing
import os

# --- socket -----------------------------------------------------------------
# Loopback only: Nginx is the sole thing that should reach the API.
bind = os.getenv("GUNICORN_BIND", "127.0.0.1:8000")
backlog = 2048

# --- workers ----------------------------------------------------------------
worker_class = "uvicorn.workers.UvicornWorker"

# Each worker runs its OWN ingestion worker. That is safe — documents are
# claimed with FOR UPDATE SKIP LOCKED, so two workers never take the same one —
# but total concurrent ingests becomes workers x MAX_CONCURRENT_INGESTS (3).
# Two workers = up to 6 documents embedding at once. Raise deliberately, with
# your embedding provider's rate limit in mind.
workers = int(os.getenv("GUNICORN_WORKERS", min(2, multiprocessing.cpu_count())))

# Long enough for a slow embedding batch on a big PDF; short enough that a
# genuinely wedged worker still gets recycled.
timeout = int(os.getenv("GUNICORN_TIMEOUT", 300))
graceful_timeout = 60
keepalive = 5

# Recycle workers periodically so a slow leak can never accumulate.
max_requests = 2000
max_requests_jitter = 200

# --- proxy ------------------------------------------------------------------
# Trust X-Forwarded-* only from the local Nginx, never from arbitrary clients:
# a spoofed X-Forwarded-For would otherwise poison logging and rate limiting.
forwarded_allow_ips = os.getenv("GUNICORN_FORWARDED_ALLOW_IPS", "127.0.0.1")
proxy_protocol = False

# --- logging ----------------------------------------------------------------
# "-" sends both streams to stdout/stderr, which aaPanel and systemd capture.
accesslog = os.getenv("GUNICORN_ACCESS_LOG", "-")
errorlog = os.getenv("GUNICORN_ERROR_LOG", "-")
loglevel = os.getenv("GUNICORN_LOG_LEVEL", "info")
access_log_format = '%(h)s %(l)s %(u)s %(t)s "%(r)s" %(s)s %(b)s "%(f)s" "%(a)s" %(L)ss'

# --- misc -------------------------------------------------------------------
preload_app = False  # each worker must build its own DB engine and event loop
proc_name = "biomass-api"
