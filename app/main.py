
from __future__ import annotations

import asyncio
import logging
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError

from app import __version__
from app.db import content_store
from app.core.config import get_settings
from app.db.client import close_mongo, get_db
from app.db.indexes import ensure_indexes
from app.core.exceptions import DatabaseUnavailableError, OryzaError
from app.core.logging import setup_logging
from app.core.security import check_secret
from app.rag.vectorstore import close_client, embed_query
from app.routers import (admin_router, 
                        analysis_router, 
                        auth_router, 
                        conversations_router, 
                        cycles_router, 
                        diagnoses_router,
                        follow_ups_router,
                        plots_router,
                        chat_router,
                        grains_router,
                        health_router,
                        offices_router,
                        spike_router)
"""FastAPI application main entry file. Served at the root on port 8005."""

logger = logging.getLogger(__name__)


async def _start_mongo(interval_seconds: int) -> None:
    """Indexes, then the content store refresh loop. Never fatal."""
    db = get_db()
    try:
        await ensure_indexes(db)
    except Exception:
        logger.warning("mongo index setup failed; serving from the JSON files", exc_info=True)
    await content_store.refresh_loop(db, interval_seconds)


def _warm_encoder() -> None:
    """Load e5 and run one forward pass off the request path. Never fatal."""
    started = time.perf_counter()
    try:
        embed_query("warmup")
        logger.info("encoder warm in %.1fs", time.perf_counter() - started)
    except Exception:
        logger.warning("encoder warmup failed; it will load on first use", exc_info=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    settings = get_settings()
    logger.info("OryzaMind %s starting | env=%s", __version__, settings.environment)
    # The ONNX session and the e5 encoder load lazily on first use. Left that
    # way deliberately: eager loading would add ~30s to startup and make an
    # unreachable Weaviate a boot failure rather than a degraded /health.
    # The encoder is warmed on a background thread instead, so the first
    # visitor does not pay the load and nginx cannot time out waiting for it.
    if settings.warmup_encoder:
        threading.Thread(target=_warm_encoder, 
                         name="encoder-warmup", daemon=True).start()
    mongo_task: asyncio.Task | None = None
    if settings.mongo_uri:
        # A missing secret fails startup; a down Atlas does not.
        check_secret("ADMIN_JWT_SECRET", settings.admin_jwt_secret)
        check_secret("FARMER_JWT_SECRET", settings.farmer_jwt_secret)
        if settings.admin_jwt_secret == settings.farmer_jwt_secret:
            raise RuntimeError("ADMIN_JWT_SECRET and FARMER_JWT_SECRET must differ")
        mongo_task = asyncio.create_task(_start_mongo(settings.content_refresh_seconds))
    try:
        yield
        
    finally:
        if mongo_task is not None:
            mongo_task.cancel()
        await close_mongo()
        close_client()
        logger.info("shutdown complete")


app = FastAPI(
    title="OryzaMind API",
    version=__version__,
    description="Rice leaf disease detection and agronomic guidance.",
    lifespan=lifespan,
)
# CORS Handling here  to avoid headless browser errors and to allow the Vite dev frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Logged-in vision runs return the new diagnosis id here; the browser
    # hides any response header CORS does not expose.
    expose_headers=["X-Diagnosis-Id", "X-Conversation-Id"],
)


@app.exception_handler(OryzaError)
async def oryza_error_handler(request: Request, exc: OryzaError) -> JSONResponse:
 
    logger.warning("%s on %s: %s", exc.code, request.url.path, exc.message)
    
    return JSONResponse(status_code=exc.status_code, content=exc.to_payload())


@app.exception_handler(PyMongoError)
async def mongo_error_handler(request: Request, exc: PyMongoError) -> JSONResponse:

    logger.warning("mongo error on %s: %s", request.url.path, type(exc).__name__)
    err = DatabaseUnavailableError()

    return JSONResponse(status_code=err.status_code, content=err.to_payload())


@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    
    logger.exception("unhandled error on %s", request.url.path)
    
    return JSONResponse(
        status_code=500,
        content={"message": "An unexpected error occurred.", "code": "internal_error"},
    )

# HTTP routes
app.include_router(health_router)
app.include_router(analysis_router)
app.include_router(spike_router)
app.include_router(grains_router)
app.include_router(chat_router)
app.include_router(offices_router)

if get_settings().mongo_uri: #  On the way v3 migration 
    app.include_router(admin_router)
    app.include_router(auth_router)
    app.include_router(plots_router)
    app.include_router(cycles_router)
    app.include_router(diagnoses_router)
    app.include_router(follow_ups_router)
    app.include_router(conversations_router)
