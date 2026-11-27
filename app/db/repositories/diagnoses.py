from __future__ import annotations

from datetime import date, datetime
from typing import Any

from app.core.exceptions import NotFoundError
from app.db.repositories._base import OwnedRepository, from_doc, oid, to_bson, utcnow
from app.models.diagnosis import Diagnosis, DiagnosisReview, LeafRecord, PanicleRecord

MAX_LIST = 100


def days_after_sowing(sowing_date: datetime | date | None, 
                      taken_at: datetime
                      ) -> int | None:
    # Days, not a growth stage: stage timing depends on variety.
    if sowing_date is None:
        return None
    sown = sowing_date.date() if isinstance(sowing_date, datetime) else sowing_date
    days = (taken_at.date() - sown).days
    
    return days if days >= 0 else None


class DiagnosisRepository(OwnedRepository):
    collection = "diagnoses"

    async def cycle_link(self, cycle_id: Any) -> dict:
        """The farmer's own cycle, or a 404. Only what the record needs."""
        doc = await self._db.productive_cycles.find_one(
            self.scope(_id=oid(cycle_id)), {"plot_id": 1, "sowing.sowing_date": 1}
        )
        if doc is None:
            raise NotFoundError("No such cycle.")
        return doc

    async def create(
        self,
        *,
        kind: str,
        model: str,
        image_count: int,
        leaf: LeafRecord | None = None,
        panicle: PanicleRecord | None = None,
        cycle: dict | None = None,
    ) -> Diagnosis:
        """create a new diagnosis record, with the server time and the days after sowing."""
        now = utcnow()
        sowing = ((cycle or {}).get("sowing") or {}).get("sowing_date")
        doc = {
            **self.scope(),
            "cycle_id": cycle["_id"] if cycle else None,
            "plot_id": cycle.get("plot_id") if cycle else None,
            "kind": kind,
            "taken_at": now,
            "days_after_sowing": days_after_sowing(sowing, now),
            "image_count": image_count,
            "model": model,
            "leaf": to_bson(leaf.model_dump(mode="json")) if leaf else None,
            "panicle": to_bson(panicle.model_dump(mode="json")) if panicle else None,
            "farmer_verdict": "unreviewed",
            "farmer_note": None,
            "created_at": now,
            "updated_at": now,
        }
        result = await self._coll.insert_one(doc)
        
        return Diagnosis.model_validate(from_doc({**doc, "_id": result.inserted_id}))


    async def list(self, 
                   cycle_id: Any | None = None, 
                   limit: int = 50
                   ) -> list[Diagnosis]:
        
        query = self.scope(cycle_id=oid(cycle_id)) if cycle_id is not None else self.scope()
        cursor = self._coll.find(query).sort("taken_at", -1).limit(min(limit, MAX_LIST))
        
        return [Diagnosis.model_validate(from_doc(doc)) async for doc in cursor]


    async def get(self, diagnosis_id: Any) -> Diagnosis:
        
        return Diagnosis.model_validate(from_doc(await self._get_doc(diagnosis_id)))


    async def review(self, diagnosis_id: Any, 
                     body: DiagnosisReview
                     ) -> Diagnosis:
        
        diagnosis_id = oid(diagnosis_id)
        await self._get_doc(diagnosis_id, {"_id": 1})
        await self._coll.update_one(
            self.scope(_id=diagnosis_id),
            { "$set": {**body.model_dump(), 
              "updated_at": utcnow()
              }
             },
        )
        return await self.get(diagnosis_id)


    async def delete(self, diagnosis_id: Any) -> None:
        
        result = await self._coll.delete_one(self.scope(_id=oid(diagnosis_id)))
        
        if result.deleted_count == 0:
            await self._get_doc(diagnosis_id)  # raises the 404
