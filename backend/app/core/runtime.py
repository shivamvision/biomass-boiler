"""Event-loop selection.

psycopg's async driver cannot run on Windows' default ProactorEventLoop
(it needs `select()`-based readiness callbacks), so every entrypoint that opens
a database connection must build the loop through this module rather than
calling `asyncio.run()` directly.
"""

from __future__ import annotations

import asyncio
import sys
from collections.abc import Callable, Coroutine
from typing import Any, TypeVar

T = TypeVar("T")

IS_WINDOWS = sys.platform == "win32"


def loop_factory() -> Callable[[], asyncio.AbstractEventLoop] | None:
    """Return the loop class to use, or None to accept the asyncio default."""
    return asyncio.SelectorEventLoop if IS_WINDOWS else None


def run_async(coro: Coroutine[Any, Any, T]) -> T:
    factory = loop_factory()
    if factory is None:
        return asyncio.run(coro)
    return asyncio.run(coro, loop_factory=factory)


INCOMPATIBLE_LOOP_MESSAGE = """
The server is running on Windows' ProactorEventLoop, which the psycopg async
driver cannot use - every database query would fail at request time.

Start the API with one of these instead:

    python run.py                      (recommended)
    uvicorn app.main:app --reload      (works: --reload runs in a subprocess,
                                        which uvicorn puts on a Selector loop)

Plain `uvicorn app.main:app` cannot be fixed from inside the application:
uvicorn 0.36+ builds its loop with `asyncio.run(..., loop_factory=...)`, chosen
from its own config before any of this code is imported.
""".strip()


def assert_compatible_loop() -> None:
    """Fail fast if the running loop cannot talk to Postgres.

    Without this the app starts cleanly and only breaks on the first query,
    which reads like a database outage rather than a launch mistake.
    """
    if not IS_WINDOWS:
        return

    proactor = getattr(asyncio, "ProactorEventLoop", None)
    if proactor is None:  # pragma: no cover - non-Windows builds
        return

    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:  # pragma: no cover - called outside a loop
        return

    if isinstance(loop, proactor):
        raise RuntimeError(INCOMPATIBLE_LOOP_MESSAGE)
