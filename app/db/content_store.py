from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from datetime import datetime, timezone

from pymongo.asynchronous.database import AsyncDatabase
"""
In-memory snapshot of the admin content store 

Tools are sync and run mid-turn, so they never touch the network: they read
this snapshot, and fall back to the committed JSON when it holds nothing. A
background task re-reads Atlas every content_refresh_seconds. A Mongo outage
keeps the last good snapshot, or the files, and never fails a chat turn.
"""

logger = logging.getLogger(__name__)

DATASET_IDS: tuple[str, ...] = (
    "fedearroz_prices",
    "fedearroz_costs",
    "fedearroz_area",
    "fedearroz_consumption",
    "fedearroz_directory",
    "rice_producer_prices",
)

# Fields a product document may never carry. We inform, we do not sell.
PRICE_FIELDS: frozenset[str] = frozenset({"price_min", "price_max", "price", "currency"})

_datasets: dict[str, dict] = {}
_versions: dict[str, int] = {}
_products: list[dict] | None = None
_loaded_at: datetime | None = None
_listeners: list[Callable[[], None]] = []


def on_change(callback: Callable[[], None]) -> None:
    """Register a cache_clear to run whenever the snapshot changes."""
    _listeners.append(callback)


def _notify() -> None:
    for callback in _listeners:
        callback()


def dataset(dataset_id: str) -> dict | None:
    return _datasets.get(dataset_id)


def products() -> list[dict] | None:
    return _products


def loaded_at() -> datetime | None:
    return _loaded_at


def product_from_doc(doc: dict) -> dict:
    row = {k: v for k, v in doc.items() if k not in PRICE_FIELDS and k not in ("_id", "updated_at", "updated_by", "created_at")}
    row["id"] = doc["_id"]
    return row


def put_dataset(dataset_id: str, 
                payload: dict, 
                version: int
                ) -> None:
    
    _datasets[dataset_id] = payload
    _versions[dataset_id] = version
    _notify()


def put_products(rows: list[dict]) -> None:
    
    global _products
    _products = rows or None
    _notify()


def reset() -> None:
    """Drop the snapshot. Tests only."""
    global _products, _loaded_at
    _datasets.clear()
    _versions.clear()
    _products = None
    _loaded_at = None
    _notify()


async def read_products(db: AsyncDatabase) -> list[dict]:
    
    cursor = db.products.find({}).sort("_id", 1)
    
    return [product_from_doc(doc) async for doc in cursor]


async def refresh(db: AsyncDatabase) -> bool:
    """Re-read Atlas into the snapshot. True when anything changed."""
    global _products, _loaded_at
    datasets: dict[str, dict] = {}
    versions: dict[str, int] = {}
    
    async for doc in db.datasets.find({"_id": {"$in": list(DATASET_IDS)}}):
        
        datasets[doc["_id"]] = doc["payload"]
        versions[doc["_id"]] = doc.get("version", 0)
        
    rows = await read_products(db)

    changed = versions != _versions or (rows or None) != _products
    
    if changed:
        _datasets.clear()
        _datasets.update(datasets)
        _versions.clear()
        _versions.update(versions)
        _products = rows or None
    _loaded_at = datetime.now(timezone.utc)
    
    if changed:
        logger.info("content store refreshed: %d datasets, %d products",
                    len(datasets), len(rows))
        _notify()
        
    return changed


async def refresh_loop(db: AsyncDatabase, 
                       interval_seconds: int
                       ) -> None:
    while True:
        try:
            await refresh(db)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.warning("content store refresh failed; keeping the last snapshot", exc_info=True)
        await asyncio.sleep(interval_seconds)
