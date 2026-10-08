"""Application entry point."""

from __future__ import annotations

import logging
import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.v1.router import api_router
from app.ai.factory import describe_providers
from app.core.config import settings
from app.core.runtime import assert_compatible_loop
from app.db.session import engine
from app.services.ingestion import ingestion_worker, pending_count, reclaim_stale_documents
from app.services.storage import StorageError, storage

logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="%(asctime)s %(levelname)-8s %(name)s: %(message)s",
)
logger = logging.getLogger("biomass")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Refuse to come up on an event loop psycopg cannot use, rather than
    # starting fine and 500-ing on every query.
    assert_compatible_loop()

    logger.info("Starting %s (%s)", settings.PROJECT_NAME, settings.ENVIRONMENT)
    logger.info("Storage root: %s", storage.root)
    logger.info("AI profile: %s", describe_providers())

    stop = asyncio.Event()
    worker: asyncio.Task | None = None

    try:
        async with engine.begin() as conn:
            await conn.execute(text("SELECT 1"))

        reclaimed = await reclaim_stale_documents()
        if reclaimed:
            logger.warning("Requeued %d document(s) orphaned mid-processing", reclaimed)

        waiting = await pending_count()
        if waiting:
            logger.info("%d document(s) waiting in the ingestion queue", waiting)

        worker = asyncio.create_task(ingestion_worker(stop), name="ingestion-worker")
    except Exception:  # noqa: BLE001
        logger.exception("Database is not reachable at startup - check DATABASE_URL")

    try:
        yield
    finally:
        stop.set()
        if worker is not None:
            worker.cancel()
            try:
                await worker
            except asyncio.CancelledError:
                pass
        await engine.dispose()


app = FastAPI(
    title=settings.PROJECT_NAME,
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
    lifespan=lifespan,
)

@app.middleware("http")
async def unhandled_errors_as_json(request: Request, call_next):
    """Turn an unhandled exception into a JSON 500 *inside* the CORS layer.

    Starlette's own 500 is produced outside the middleware stack, so it carries
    no CORS headers: the browser then blocks it and the admin panel can only
    report "could not reach the server", hiding the real fault. Catching it here
    means the response goes back out through CORSMiddleware like any other.
    """
    try:
        return await call_next(request)
    except Exception:  # noqa: BLE001 - logged, then reported as a plain 500
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal server error. Check the API log for the traceback."},
        )


# Added last, so it is the outermost layer and every response - including the
# 500 above - passes through it.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.exception_handler(StorageError)
async def storage_error_handler(request: Request, exc: StorageError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST, content={"detail": str(exc)}
    )


@app.get("/health", tags=["health"])
async def health() -> dict:
    database = "ok"
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001
        database = f"error: {exc.__class__.__name__}"

    return {
        "status": "ok" if database == "ok" else "degraded",
        "environment": settings.ENVIRONMENT,
        "database": database,
        "ai": describe_providers(),
    }


app.include_router(api_router, prefix=settings.API_V1_PREFIX)
