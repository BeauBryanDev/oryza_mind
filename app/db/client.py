from __future__ import annotations

import logging
from functools import lru_cache

from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import get_settings

# MongoDB Atlas client. Optional: with no MONGO_URI the app runs as v2.

logger = logging.getLogger(__name__)


def mongo_enabled() -> bool:
    return bool(get_settings().mongo_uri)


@lru_cache
def get_mongo_client() -> AsyncMongoClient | None:
    # Connects lazily: constructing the client does no network I/O, so an
    # unreachable Atlas cannot fail startup.
    settings = get_settings()
    if not settings.mongo_uri:
        return None
    
    return AsyncMongoClient(
        settings.mongo_uri,
        appname="oryza-mind",
        tz_aware=True,
        serverSelectionTimeoutMS=settings.mongo_timeout_ms,
    )


def get_db() -> AsyncDatabase | None:
    
    client = get_mongo_client()
    
    return client[get_settings().mongo_db_name] if client is not None else None


async def ping() -> bool:
    db = get_db()
    if db is None:
        return False
    try:
        await db.command("ping")
        return True
    except Exception:
        logger.warning("mongo not reachable", exc_info=True)
        return False


async def close_mongo() -> None:
    
    if get_mongo_client.cache_info().currsize:
        
        client = get_mongo_client()
        
        if client is not None:
            await client.close()
            
        get_mongo_client.cache_clear()
