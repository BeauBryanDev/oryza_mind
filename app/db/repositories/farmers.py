from __future__ import annotations

from datetime import timedelta

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import DuplicateRecordError, NotFoundError
from app.db.repositories._base import from_doc, oid, utcnow
from app.models.farmer import Farmer, FarmerProfileUpdate, FarmerSignup

# Everything a farmer owns. Deleting the account deletes all of it (Ley 1581) Colombia.
FARMER_OWNED_COLLECTIONS: tuple[str, ...] = (
    "plots",
    "productive_cycles",
    "collaborators",
    "diagnoses",
    "conversations",
    "messages",
    "follow_ups",
)


class FarmerRepository:

    def __init__(self, db: AsyncDatabase):
        self._db = db
        self._coll = db.farmers

    async def create(self, signup: FarmerSignup, 
                     password_hash: str
                     ) -> Farmer:
        
        now = utcnow()
        doc = {
            **signup.model_dump(exclude={"phone", "password", "consent"}),
            "phone_e164": signup.phone,
            "password_hash": password_hash,
            "consent": {**signup.consent.model_dump(), 
                        "accepted_at": now},
            "status": "active",
            "failed_logins": 0,
            "locked_until": None,
            "last_login_at": None,
            # Bumped on logout and password change; refresh tokens carry it.
            "token_version": 0,
            "created_at": now,
            "updated_at": now,
        }
        try:
            result = await self._coll.insert_one(doc)
        except DuplicateKeyError:
            raise DuplicateRecordError("An account with this phone number already exists.")
        
        return Farmer.model_validate(from_doc({**doc, "_id": result.inserted_id}))


    async def get(self, farmer_id: ObjectId | str) -> Farmer:
        
        doc = await self._coll.find_one({"_id": oid(farmer_id), "status": "active"})
        if doc is None:
            raise NotFoundError()
        
        return Farmer.model_validate(from_doc(doc))


    async def get_credentials(self, *, 
                              phone: str | None = None, 
                              farmer_id: ObjectId | None = None
                              ) -> dict | None:
        """The raw document, hash included. For the auth service only, never a response."""
        query = {"phone_e164": phone} if phone is not None else {"_id": farmer_id}
        
        return await self._coll.find_one(query)


    async def record_failed_login(self, 
                                  farmer_id: ObjectId, 
                                  max_failures: int, 
                                  lock_minutes: int
                                  ) -> bool:
        """Count a failure; lock for lock_minutes at max_failures. True when it locked."""
        doc = await self._coll.find_one_and_update(
            {"_id": farmer_id},
            {"$inc": {"failed_logins": 1}, 
             "$set": {"updated_at": utcnow()}},
            return_document=ReturnDocument.AFTER,
        )
        if doc is None or doc.get("failed_logins", 0) < max_failures:
            return False
        
        await self._coll.update_one(
            {"_id": farmer_id},
            {"$set": {"failed_logins": 0,
                      "locked_until": utcnow() + timedelta(minutes=lock_minutes)
                      }
             },
        )
        return True


    async def record_login(self, farmer_id: ObjectId) -> None:
        now = utcnow()
        await self._coll.update_one(
            {"_id": farmer_id},
            {"$set": {
                        "failed_logins": 0, 
                        "locked_until": None, 
                        "last_login_at": now, 
                        "updated_at": now
                        }
             },
        )

    async def update_profile(self, farmer_id: ObjectId | str, 
                             changes: FarmerProfileUpdate
                             ) -> Farmer:
        
        fields = changes.model_dump(exclude_unset=True)
        if fields:
            await self._coll.update_one(
                {"_id": oid(farmer_id), "status": "active"},
                {"$set": {**fields, "updated_at": utcnow()}},
            )
        return await self.get(farmer_id)


    async def set_password(self, farmer_id: ObjectId, 
                           password_hash: str
                           ) -> None:
        # Changing the password ends every other session.
        await self._coll.update_one(
            {"_id": farmer_id},
            {"$set": {
                        "password_hash": password_hash,
                        "updated_at": utcnow()
                    }, 
                        "$inc": {"token_version": 1}
            },
        )


    async def revoke_sessions(self, farmer_id: ObjectId) -> None:
        await self._coll.update_one({"_id": farmer_id}, {"$inc": {"token_version": 1}})


    async def delete(self, farmer_id: ObjectId | str) -> dict[str, int]:
        """
        Cascade delete. status "deleted" is set first, so the account stops
        authenticating while the cascade runs; the farmer document goes last,
        so a failed run can be retried.
        """
        farmer_id = oid(farmer_id)
        await self._coll.update_one({"_id": farmer_id}, 
                                    {"$set": {"status": "deleted", 
                                              "updated_at": utcnow()
                                              }})
        
        counts: dict[str, int] = {}
        for name in FARMER_OWNED_COLLECTIONS:
            result = await self._db[name].delete_many({"farmer_id": farmer_id})
            counts[name] = result.deleted_count
            
        await self._coll.delete_one({"_id": farmer_id})
        
        return counts
