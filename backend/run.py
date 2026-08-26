"""Development / production server entrypoint:  python run.py

Prefer this over calling `uvicorn app.main:app` directly. On Windows, plain
uvicorn only selects a psycopg-compatible event loop when --reload happens to
spawn a subprocess; this script pins the correct loop on every code path.
"""

from __future__ import annotations

import argparse
import asyncio

import uvicorn

from app.core.config import settings
from app.core.runtime import loop_factory


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the API server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--reload", action="store_true", default=settings.DEBUG)
    parser.add_argument("--no-reload", dest="reload", action="store_false")
    parser.add_argument("--workers", type=int, default=1)
    args = parser.parse_args()

    config = uvicorn.Config(
        "app.main:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
        workers=None if args.reload else args.workers,
        loop="asyncio",
        log_level="debug" if settings.DEBUG else "info",
    )
    server = uvicorn.Server(config)

    if config.should_reload or (config.workers or 1) > 1:
        # The supervisor spawns worker subprocesses, which uvicorn already
        # starts on a SelectorEventLoop.
        server.run()
        return

    factory = loop_factory()
    if factory is None:
        asyncio.run(server.serve())
    else:
        asyncio.run(server.serve(), loop_factory=factory)


if __name__ == "__main__":
    main()
