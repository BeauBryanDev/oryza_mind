from __future__ import annotations

from fastapi import APIRouter, Query, Response
from pydantic import Field

from app.db.repositories.conversations import MAX_LIST
from app.models.conversation import Conversation, ConversationDetail
from app.routers.deps import Conversations
from app.schemas.common import CamelModel
"""A farmer's saved chats. They expire 180 days after the last message."""

router = APIRouter(prefix="/conversations", tags=["conversations"])


class Rename(CamelModel):
    title: str = Field(min_length=1, max_length=200)


@router.get("", response_model=list[Conversation])
async def list_conversations(
    conversations: Conversations,
    cycle_id: str | None = Query(default=None, alias="cycleId"),
    limit: int = Query(default=50, ge=1, le=MAX_LIST),
) -> list[Conversation]:
    return await conversations.list(cycle_id, limit)


@router.get("/{conversation_id}", response_model=ConversationDetail)
async def get_conversation(conversation_id: str, 
                           conversations: Conversations
                           ) -> ConversationDetail:
    return await conversations.detail(conversation_id)


@router.patch("/{conversation_id}", response_model=Conversation)
async def rename_conversation(conversation_id: str, 
                              body: Rename, 
                              conversations: Conversations
                              ) -> Conversation:
    return await conversations.rename(conversation_id, body.title)


@router.delete("/{conversation_id}", status_code=204)
async def delete_conversation(conversation_id: str, 
                              conversations: Conversations
                              ) -> Response:
    # Messages go at once, not when the TTL monitor gets to them.
    await conversations.delete(conversation_id)
    return Response(status_code=204)
