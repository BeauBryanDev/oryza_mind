from __future__ import annotations

from typing import Any

from pymongo.errors import DuplicateKeyError

from app.core.exceptions import CycleClosedError, DuplicateRecordError, StaleWriteError
from app.db.repositories._base import OwnedRepository, from_doc, oid, to_bson, utcnow
from app.models.cycle import (
    SECTION_ADAPTERS,
    CycleCreate,
    CycleSummary,
    Info,
    ProductiveCycle,
)
from app.models.plot import Plot
from app.services.cycle_totals import COST_SECTIONS, derive_status, recompute

DUPLICATE_CYCLE = "This lot already has a cycle for that year and semester."
# Every section whose line totals depend on the area snapshot.
_AREA_DEPENDENT = (*COST_SECTIONS, "other_expenses")
_SUMMARY_FIELDS = {"plot_id": 1, 
                   "version": 1, 
                   "status": 1, 
                   "info": 1, 
                   "totals": 1,
                   "sowing.sowing_date": 1,
                   "created_at": 1, 
                   "updated_at": 1}


def _summary(doc: dict) -> CycleSummary:
    out = from_doc(doc)
    out["sowing_date"] = (out.pop("sowing", None) or {}).get("sowing_date")
    return CycleSummary.model_validate(out)


def _dump(section: str, value: Any) -> Any:
    return to_bson(SECTION_ADAPTERS[section].dump_python(value, mode="python"))


class CycleRepository(OwnedRepository):
    collection = "productive_cycles"

    async def list(self, plot_id: Any | None = None) -> list[CycleSummary]:
        
        query = self.scope(plot_id=oid(plot_id)) if plot_id is not None else self.scope()
        cursor = self._coll.find(query, _SUMMARY_FIELDS).sort([("info.year", -1), ("info.semester", -1)])
        
        return [_summary(doc) async for doc in cursor]


    async def get(self, cycle_id: Any) -> ProductiveCycle:
        return ProductiveCycle.model_validate(from_doc(await self._get_doc(cycle_id)))

    async def active(self) -> list[ProductiveCycle]:
        
        cursor = self._coll.find(self.scope(status="active"))
        
        return [ProductiveCycle.model_validate(from_doc(doc)) async for doc in cursor]


    async def create(self, body: CycleCreate, plot: Plot) -> ProductiveCycle:
        """plot comes from PlotRepository bound to the same farmer, so it is theirs."""
        now = utcnow()
        info = Info(
            year=body.year,
            semester=body.semester,
            system=body.system,
            irrigation_district=body.irrigation_district,
            previous_crop=body.previous_crop,
            # The snapshot: a later resurvey of the plot never rewrites this cycle.
            area_hectares=plot.area_hectares,
        )
        cycle = ProductiveCycle(
            id="000000000000000000000000",
            farmer_id=str(self.farmer_id),
            plot_id=plot.id,
            info=info,
            created_at=now,
            updated_at=now,
        )
        recompute(cycle, now)
        doc = to_bson(cycle.model_dump(mode="python", exclude={"id", "farmer_id", "plot_id"}))
        doc.update(self.scope(plot_id=oid(plot.id)))
        try:
            result = await self._coll.insert_one(doc)
            
        except DuplicateKeyError:
            raise DuplicateRecordError(DUPLICATE_CYCLE)
        
        return await self.get(result.inserted_id)


    async def _versioned_update(self, 
                                cycle: ProductiveCycle, 
                                version: int, 
                                fields: dict
                                ) -> ProductiveCycle:
        # Optimistic concurrency : zero matched means someone saved
        # since this version was read, and their save must not be erased.
        try:
            result = await self._coll.update_one(
                self.scope(_id=oid(cycle.id), version=version),
                {"$set": {**fields, 
                          "updated_at": utcnow()
                          }, 
                 "$inc": {"version": 1}
                 },
            )
        except DuplicateKeyError:
            raise DuplicateRecordError(DUPLICATE_CYCLE)
        
        if result.matched_count == 0:
            raise StaleWriteError()
        
        return await self.get(cycle.id)


    async def write_section(self, 
                            cycle_id: Any, 
                            section: str, 
                            data: Any, 
                            version: int
                            ) -> ProductiveCycle:
        """
        Validate one section, recompute every total, write with a version check.
        Raises KeyError for an unknown section, ValidationError for a bad body.
        """
        adapter = SECTION_ADAPTERS[section]
        cycle = await self.get(cycle_id)
        if cycle.status == "closed":
            raise CycleClosedError()
        if cycle.version != version:
            raise StaleWriteError()

        setattr(cycle, section, adapter.validate_python(data))
        now = utcnow()
        recompute(cycle, now)
        cycle.status = derive_status(cycle)

        # A new area snapshot changes the line totals of every section.
        touched = _AREA_DEPENDENT if section == "info" else (section,)
        fields = {name: _dump(name, getattr(cycle, name)) for name in {section, *touched}}
        fields["totals"] = to_bson(cycle.totals.model_dump(mode="python"))
        fields["status"] = cycle.status
        
        return await self._versioned_update(cycle, version, fields)


    async def set_closed(self, 
                         cycle_id: Any, 
                         version: int, 
                         closed: bool
                         ) -> ProductiveCycle:
        
        cycle = await self.get(cycle_id)
        if cycle.version != version:
            raise StaleWriteError()
        cycle.status = "closed" if closed else "planning"
        if not closed:
            cycle.status = derive_status(cycle)
            
        return await self._versioned_update(cycle, version, {"status": cycle.status})


    async def delete(self, cycle_id: Any) -> None:
        cycle_id = oid(cycle_id)
        await self._get_doc(cycle_id, {"_id": 1})
        await detach_cycles(self._db, self.farmer_id, [cycle_id])
        await self._coll.delete_one(self.scope(_id=cycle_id))


async def detach_cycles(db, farmer_id, cycle_ids: list) -> None:
    """
    Before cycles go: their follow-ups go with them, their diagnoses stay.
    Diagnoses are the crop's history and live as long as the account (§12.1).
    """
    if not cycle_ids:
        return
    
    scope = {"farmer_id": farmer_id, "cycle_id": {"$in": cycle_ids}}
    await db.follow_ups.delete_many(scope)
    await db.diagnoses.update_many(scope, {"$set": {
                                                    "cycle_id": None, 
                                                    "plot_id": None, 
                                                    "updated_at": utcnow()
                                                    }
                                           })
