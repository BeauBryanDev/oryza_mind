from __future__ import annotations

from typing import Any

from app.db.repositories._base import OwnedRepository, from_doc, oid, utcnow
from app.models.collaborator import Collaborator, CollaboratorCreate, CollaboratorUpdate


class CollaboratorRepository(OwnedRepository):
    """The Cartilla's Directorio colaboradores. Visible to the owner only."""

    collection = "collaborators"

    async def list(self) -> list[Collaborator]:
        
        cursor = self._coll.find(self.scope()).sort("name", 1)
        
        return [Collaborator.model_validate(from_doc(doc)) async for doc in cursor]


    async def get(self, collaborator_id: Any) -> Collaborator:
        
        return Collaborator.model_validate(from_doc(await self._get_doc(collaborator_id)))


    async def create(self, body: CollaboratorCreate) -> Collaborator:
        
        now = utcnow()
        doc = {**body.model_dump(), 
               **self.scope(), 
               "created_at": now,
               "updated_at": now
               }
        result = await self._coll.insert_one(doc)
        
        return Collaborator.model_validate(from_doc({**doc, "_id": result.inserted_id}))


    async def update(self, collaborator_id: Any, 
                     changes: CollaboratorUpdate
                     ) -> Collaborator:
        
        collaborator_id = oid(collaborator_id)
        fields = changes.model_dump(exclude_unset=True)
        if fields:
            await self._coll.update_one(
                self.scope(_id=collaborator_id), 
                {"$set": {**fields, 
                          "updated_at": utcnow()
                          }
                 }
            )
        return await self.get(collaborator_id)

    async def delete(self, collaborator_id: Any) -> None:
        
        result = await self._coll.delete_one(self.scope(_id=oid(collaborator_id)))
        
        if result.deleted_count == 0:
            
            await self._get_doc(collaborator_id)  # raises the 404
