from __future__ import annotations

from typing import Any

from pymongo.errors import DuplicateKeyError

from app.core.exceptions import DuplicateRecordError
from app.db.repositories._base import OwnedRepository, from_doc, oid, utcnow
from app.db.repositories.cycles import detach_cycles
from app.models.plot import Plot, PlotCreate, PlotUpdate

DUPLICATE_LOT = "This farm already has a lot with that name."


class PlotRepository(OwnedRepository):
    collection = "plots"

    async def list(self, include_archived: bool = False) -> list[Plot]:
        query = self.scope() if include_archived else self.scope(archived=False)
        cursor = self._coll.find(query).sort([("farm_name", 1), ("lot_name", 1)])
        
        return [Plot.model_validate(from_doc(doc)) async for doc in cursor]


    async def get(self, plot_id: Any) -> Plot:
        
        return Plot.model_validate(from_doc(await self._get_doc(plot_id)))


    async def create(self, body: PlotCreate) -> Plot:
        now = utcnow()
        doc = {**body.model_dump(), 
               **self.scope(),
               "archived": False, 
               "created_at": now, 
               "updated_at": now
               }
        try:
            result = await self._coll.insert_one(doc)
        except DuplicateKeyError:
            raise DuplicateRecordError(DUPLICATE_LOT)
        
        return Plot.model_validate(from_doc({**doc, "_id": result.inserted_id}))


    async def update(self, plot_id: Any, 
                     changes: PlotUpdate
                     ) -> Plot:
        
        plot_id = oid(plot_id)
        fields = changes.model_dump(exclude_unset=True, exclude_none=True)
        if fields:
            try:
                result = await self._coll.update_one(
                    self.scope(_id=plot_id), 
                    {"$set": {**fields, "updated_at": utcnow()}}
                )
            except DuplicateKeyError:
                raise DuplicateRecordError(DUPLICATE_LOT)
            
            if result.matched_count == 0:
                return await self.get(plot_id)  # raises the 404
            
        return await self.get(plot_id)

    async def delete(self, plot_id: Any) -> None:
        """Hard delete takes the plot's cycles with it. Prefer archiving."""
        plot_id = oid(plot_id)
        await self._get_doc(plot_id, {"_id": 1})
        cycle_ids = [d["_id"] async for d in self._db.productive_cycles.find(self.scope(plot_id=plot_id), {"_id": 1})]
        await detach_cycles(self._db, self.farmer_id, cycle_ids)
        await self._db.productive_cycles.delete_many(self.scope(plot_id=plot_id))
        await self._coll.delete_one(self.scope(_id=plot_id))
