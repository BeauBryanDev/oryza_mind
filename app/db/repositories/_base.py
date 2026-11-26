from __future__ import annotations

import datetime as dt
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from pymongo.asynchronous.database import AsyncDatabase

from app.core.exceptions import NotFoundError

# MongoDB has no timezone-aware date type: calendar days are stored at 00:00 UTC (§0).

def utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def oid(value: Any) -> ObjectId:
    """A malformed id is a 404 like any other miss, never a 500."""
    if isinstance(value, ObjectId):
        return value
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise NotFoundError()


def to_bson(value: Any) -> Any:
    """BSON has no date type: calendar days are stored at 00:00 UTC (§0)."""
    if isinstance(value, dict):
        return {k: to_bson(v) for k, v in value.items()}
    
    if isinstance(value, list):
        return [to_bson(v) for v in value]
    
    if isinstance(value, dt.date) and not isinstance(value, dt.datetime):
        
        return dt.datetime(value.year,
                           value.month, 
                           value.day, 
                           tzinfo=dt.timezone.utc)
        
    return value


def from_doc(doc: dict) -> dict:
    out = {k: v for k, v in doc.items() if k != "_id"}
    out["id"] = doc["_id"]
    return out


class OwnedRepository:
    """
    A repository bound to one farmer at construction, from the token.

    Every query goes through scope(), so no method can read or write another
    farmer's record, and a miss is a 404 whether the id is absent or not theirs.
    """

    collection: str

    def __init__(self, db: AsyncDatabase, farmer_id: ObjectId | str):
        self._db = db
        self._coll = db[self.collection]
        self.farmer_id = oid(farmer_id)

    def scope(self, **extra: Any) -> dict:
        return {"farmer_id": self.farmer_id, **extra}

    async def _get_doc(self, record_id: Any, 
                       projection: dict | None = None
                       ) -> dict:
        
        doc = await self._coll.find_one(self.scope(_id=oid(record_id)), projection)
        if doc is None:
            raise NotFoundError()
        
        return doc
