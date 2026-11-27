from __future__ import annotations

from typing import Any

from bson import ObjectId

from app.core.exceptions import NotFoundError
from app.db.repositories._base import OwnedRepository, from_doc, oid, utcnow
from app.models.conversation import Conversation, ConversationDetail, Message, title_from
from app.schemas.chat import ChatTurn, Citation, Role

MAX_LIST = 100


class ConversationRepository(OwnedRepository):
    """conversations + messages, one farmer's only."""

    collection = "conversations"

    @property
    def _messages(self):
        return self._db.messages

    async def owned_id(self, collection: str, 
                       record_id: Any
                       ) -> ObjectId:
        """The id of the farmer's own cycle or diagnosis, or a 404."""
        record_id = oid(record_id)
        
        if await self._db[collection].find_one(self.scope(_id=record_id), {"_id": 1}) is None:
            raise NotFoundError()
        
        return record_id


    async def create(self, first_message: str, 
                     cycle_id: ObjectId | None = None
                     ) -> Conversation:
        
        now = utcnow()
        doc = {
            **self.scope(),
            "cycle_id": cycle_id,
            "title": title_from(first_message),
            "last_message_at": now,
            "created_at": now,
            "updated_at": now,
        }
        result = await self._coll.insert_one(doc)
        
        return Conversation.model_validate(from_doc({**doc, "_id": result.inserted_id}))


    async def get(self, conversation_id: Any) -> Conversation:
        
        return Conversation.model_validate(from_doc(await self._get_doc(conversation_id)))

    async def list(self, cycle_id: Any | None = None, 
                   limit: int = 50
                   ) -> list[Conversation]:
        
        query = self.scope(cycle_id=oid(cycle_id)) if cycle_id is not None else self.scope()
        cursor = self._coll.find(query).sort("last_message_at", -1).limit(min(limit, MAX_LIST))
        
        return [Conversation.model_validate(from_doc(doc)) async for doc in cursor]


    async def messages(self, conversation_id: Any, 
                       limit: int | None = None
                       ) -> list[Message]:
        """In order. With a limit, the most recent `limit` messages, still in order."""
        query = self.scope(conversation_id=oid(conversation_id))
        cursor = self._messages.find(query).sort([("created_at", -1), ("_id", -1)])
        if limit is not None:
            cursor = cursor.limit(limit)
        rows = [Message.model_validate(from_doc(doc)) async for doc in cursor]
        return rows[::-1]


    async def history(self, conversation_id: Any, 
                      limit: int
                      ) -> list[ChatTurn]:
        """
        What the agent sees. Every assistant turn here was written by the
        server, so the tool consent floor cannot be opened by a forged one.
        """
        return [ChatTurn(role=Role(m.role), content=m.content)
                for m in await self.messages(conversation_id, limit)]


    async def detail(self, conversation_id: Any) -> ConversationDetail:
        
        conversation = await self.get(conversation_id)
        
        return ConversationDetail(**conversation.model_dump(),
                                  messages=await self.messages(conversation.id)
                                  )

    async def append_turn(
        self,
        conversation_id: Any,
        user_text: str,
        reply: str,
        citations: list[Citation],
        tools_used: list[str],
        diagnosis_id: ObjectId | None = None,
    ) -> None:
        conversation_id = oid(conversation_id)
        now = utcnow()
        base = {**self.scope(), 
                "conversation_id": conversation_id, 
                "diagnosis_id": diagnosis_id
                }
        # The system prompt, retrieved passages and raw tool output are rebuilt
        # every turn and never stored (§12.3).
        await self._messages.insert_many([
            {**base, "role": "user", 
             "content": user_text, 
             "citations": [], 
             "tools_used": [],
             "created_at": now
             },
            {**base, "role": "assistant", 
             "content": reply,
             "citations": [c.model_dump() for c in citations],
             "tools_used": tools_used,
             "created_at": utcnow()
             },
        ], ordered=True)
        # Moving last_message_at is what keeps an active conversation from expiring.
        await self._coll.update_one(
            self.scope(_id=conversation_id), 
            {"$set": {"last_message_at": now, 
                      "updated_at": now}
             }
        )

    async def rename(self, conversation_id: Any, 
                     title: str
                     ) -> Conversation:
        
        conversation_id = oid(conversation_id)
        await self._get_doc(conversation_id, {"_id": 1})
        await self._coll.update_one(
            self.scope(_id=conversation_id), 
            {"$set": {"title": title_from(title), 
                      "updated_at": utcnow()
                      }
             }
        )
        return await self.get(conversation_id)


    async def delete(self, conversation_id: Any) -> None:
        """Deletes its messages at once, without waiting for TTL."""
        conversation_id = oid(conversation_id)
        await self._get_doc(conversation_id, {"_id": 1})
        await self._messages.delete_many(self.scope(conversation_id=conversation_id))
        await self._coll.delete_one(self.scope(_id=conversation_id))
