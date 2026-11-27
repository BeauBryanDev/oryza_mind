from __future__ import annotations

from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.db.repositories._base import OwnedRepository, from_doc, oid, utcnow
from app.models.follow_up import FollowUp


class FollowUpRepository(OwnedRepository):
    collection = "follow_ups"

    async def source_seen(self, 
                          kind: str,
                          source_id: str, 
                          disease: str | None
                          ) -> bool:
        """Any follow-up, in any status, from this source. Rules fire once per source."""
        doc = await self._coll.find_one(
            self.scope(**{"source.kind": kind, 
                          "source.id": source_id}, 
                          disease=disease), {"_id": 1}
        )
        return doc is not None


    async def open(self, 
                   cycle_id: ObjectId, 
                   disease: str | None, 
                   reason: str,
                   kind: str, 
                   source_id: str, 
                   due_at: datetime
                   ) -> bool:
        """False when a re-check for this disease is already pending on the cycle."""
        pending = self.scope(cycle_id=cycle_id, disease=disease, status="pending")
        if await self._coll.find_one(pending, {"_id": 1}):
            return False
        now = utcnow()
        try:
            await self._coll.insert_one({
                **self.scope(),
                "cycle_id": cycle_id,
                "disease": disease,
                "reason": reason,
                "source": {"kind": kind, "id": source_id},
                "due_at": due_at,
                "status": "pending",
                "resolved_by": None,
                "created_at": now,
                "updated_at": now,
            })
        except DuplicateKeyError:
            # The partial unique index catches two writers racing past the check.
            return False
        return True


    async def retarget_pending(self, 
                               cycle_id: ObjectId, 
                               disease: str | None, 
                               reason: str,
                               kind: str, 
                               source_id: str, 
                               due_at: datetime
                               ) -> bool:
        
        result = await self._coll.update_one(
            self.scope(cycle_id=cycle_id,
                       disease=disease, 
                       status="pending"),
            {"$set": {"reason": reason, 
                      "source": {"kind": kind, "id": source_id},
                      "due_at": due_at, 
                      "updated_at": utcnow()
                      }
             },
        )
        return result.modified_count > 0
    

    async def close_due(self, 
                        cycle_id: ObjectId, 
                        leaf: bool, 
                        diagnosis_id: ObjectId, 
                        now: datetime
                        ) -> int:
        """A new diagnosis of the same kind after due_at closes the re-check as done."""
        disease = {"$ne": None} if leaf else None
        result = await self._coll.update_many(
            self.scope(cycle_id=cycle_id, 
                       status="pending", 
                       disease=disease, 
                       due_at={"$lte": now}
                       ),
            {"$set": {"status": "done", 
                      "resolved_by": diagnosis_id, 
                      "updated_at": now}
             },
        )
        return result.modified_count


    async def dismiss_from_source(self, kind: str, 
                                  source_id: str
                                  ) -> int:
        """delete or dismiss all pending follow-ups from a source, e.g. a treatment application."""
        result = await self._coll.update_many(
            self.scope(status="pending", 
                       **{"source.kind": kind, 
                          "source.id": source_id}
                       ),
            {"$set": {"status": "dismissed", 
                      "updated_at": utcnow()
                      }
             },
        )
        return result.modified_count


    async def list(self, 
                   status: str | None = None, 
                   cycle_id: Any | None = None
                   ) -> list[FollowUp]:
        
        query = self.scope()
        if status is not None:
            query["status"] = status
        if cycle_id is not None:
            query["cycle_id"] = oid(cycle_id)
        cursor = self._coll.find(query).sort("due_at", 1)
        
        return [FollowUp.model_validate(from_doc(doc)) async for doc in cursor]


    async def get(self, follow_up_id: Any) -> FollowUp:
        return FollowUp.model_validate(from_doc(await self._get_doc(follow_up_id)))


    async def dismiss(self, follow_up_id: Any) -> FollowUp:
        """The farmer may dismiss a pending re-check. Only a diagnosis marks one done."""
        follow_up_id = oid(follow_up_id)
        await self._get_doc(follow_up_id, {"_id": 1})
        
        await self._coll.update_one(
            self.scope(_id=follow_up_id, status="pending"),
            {"$set": {"status": "dismissed", 
                      "updated_at": utcnow()
                      }
             },
        )
        return await self.get(follow_up_id)


    async def delete_for_cycles(self, cycle_ids: list[ObjectId]) -> None:
        
        await self._coll.delete_many(self.scope(cycle_id={"$in": cycle_ids}))
