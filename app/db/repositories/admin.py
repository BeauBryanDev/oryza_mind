from __future__ import annotations

from typing import Any

from bson import ObjectId
from pymongo.asynchronous.database import AsyncDatabase

from app.core.exceptions import NotFoundError, StaleWriteError
from app.db import content_store
from app.db.repositories._base import oid, utcnow


class AdminUserRepository:

    def __init__(self, db: AsyncDatabase):
        self._coll = db.admin_users

    async def get_credentials(self, username: str) -> dict | None:
        return await self._coll.find_one({"username": username.strip().lower()})

    async def get(self, admin_id: ObjectId | str) -> dict | None:
        try:
            return await self._coll.find_one({"_id": oid(admin_id)}, 
                                             {"password_hash": 0})
        except NotFoundError:
            return None

    async def record_login(self, admin_id: ObjectId) -> None:
        await self._coll.update_one({"_id": admin_id}, 
                                    {"$set": {"last_login_at": utcnow()}})


class DatasetRepository:
    """datasets: one document per tool dataset, the JSON stored verbatim (§5.2)."""

    def __init__(self, db: AsyncDatabase):
        self._coll = db.datasets


    async def list(self) -> list[dict]:
        cursor = self._coll.find({"_id": {"$in": list(content_store.DATASET_IDS)}}, {"payload": 0})
        return [doc async for doc in cursor.sort("_id", 1)]


    async def get(self, dataset_id: str) -> dict:
        doc = await self._coll.find_one({"_id": dataset_id})
        if doc is None:
            raise NotFoundError()
        return doc


    async def write(self, dataset_id: str, 
                    payload: dict, 
                    source_note: str,
                    version: int | None, 
                    updated_by: str
                    ) -> int:
        """Create when version is None, otherwise a versioned replace. Returns the new version."""
        now = utcnow()
        fields = {"payload": payload, 
                  "source_note": source_note, 
                  "updated_at": now, 
                  "updated_by": updated_by
                  }
        if version is None:
            if await self._coll.find_one({"_id": dataset_id}, {"_id": 1}):
                raise StaleWriteError("This dataset exists; send the version you read.")
            
            await self._coll.insert_one({"_id": dataset_id,
                                         **fields, "version": 1, 
                                         "created_at": now})
            new_version = 1
            
        else:
            result = await self._coll.update_one(
                {"_id": dataset_id, 
                 "version": version
                 },
                {"$set": fields, 
                 "$inc": {"version": 1}
                 }
            )
            if result.matched_count == 0:
                raise StaleWriteError()
            
            new_version = version + 1
            
        content_store.put_dataset(dataset_id, payload, new_version)
        
        return new_version


class ProductRepository:
    """products: one document per agrochemical product. No price, ever."""

    def __init__(self, db: AsyncDatabase):
        self._db = db
        self._coll = db.products

    async def list(self) -> list[dict]:
        return [doc async for doc in self._coll.find({}).sort("_id", 1)]

    async def get(self, product_id: str) -> dict:
        doc = await self._coll.find_one({"_id": product_id})
        if doc is None:
            raise NotFoundError()
        return doc

    async def upsert(self, product_id: str, 
                     fields: dict[str, Any], 
                     updated_by: str
                     ) -> dict:
        
        if content_store.PRICE_FIELDS & fields.keys():
            raise ValueError("products carry no price")
        
        now = utcnow()
        await self._coll.update_one(
            {"_id": product_id},
            {
                "$set": {**fields, 
                         "updated_at": now, 
                         "updated_by": updated_by
                         },
                "$setOnInsert": {"created_at": now},
                # Clears price fields on a document written before the guard.
                "$unset": {name: "" for name in content_store.PRICE_FIELDS},
            },
            upsert=True,
        )
        await self._publish()
        
        return await self.get(product_id)

    async def delete(self, product_id: str) -> None:
        
        result = await self._coll.delete_one({"_id": product_id})
        
        if result.deleted_count == 0:
            raise NotFoundError()
        
        await self._publish()

    async def _publish(self) -> None:
        content_store.put_products(await content_store.read_products(self._db))
