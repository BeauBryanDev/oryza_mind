from __future__ import annotations

import logging
from dataclasses import dataclass, field

from bson import ObjectId

from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.db.client import get_db
from app.db.repositories.conversations import ConversationRepository
from app.schemas.chat import ChatRequest, ChatResponse, ChatTurn
"""
Server-side chat history for logged-in farmers.

For a farmer the history in the request body is never used. If storage is
unreachable the turn runs with no history at all, so the tool consent floor
stays closed rather than falling back to input a client can forge.
"""

logger = logging.getLogger(__name__)


@dataclass
class ChatSession:
    repo: ConversationRepository
    conversation_id: ObjectId | None
    cycle_id: ObjectId | None
    diagnosis_id: ObjectId | None
    history: list[ChatTurn] = field(default_factory=list)


async def open_session(farmer_id: ObjectId, 
                       request: ChatRequest
                       ) -> ChatSession | None:
    """
    None means "answer, but remember nothing": no database, a deleted account,
    or Mongo down. A conversation, cycle or diagnosis the farmer does not own
    is a 404, the same as every other farmer route.
    """
    db = get_db()
    if db is None:
        return None
    try:
        farmer = await db.farmers.find_one({"_id": farmer_id}, {"status": 1})
        if farmer is None or farmer.get("status") != "active":
            return None
        repo = ConversationRepository(db, farmer_id)
        diagnosis_id = await repo.owned_id("diagnoses", request.diagnosis_id) if request.diagnosis_id else None

        if request.conversation_id:
            conversation = await repo.get(request.conversation_id)
            history = await repo.history(conversation.id, get_settings().chat_history_messages)
            cycle_id = ObjectId(conversation.cycle_id) if conversation.cycle_id else None
            
            return ChatSession(repo, ObjectId(conversation.id), cycle_id, diagnosis_id, history)

        cycle_id = await repo.owned_id("productive_cycles", request.cycle_id) if request.cycle_id else None
        # Created only once a reply exists, so a failed turn leaves no empty thread.
        return ChatSession(repo, None, cycle_id, diagnosis_id)
    
    except NotFoundError:
        raise
    
    except Exception:
        logger.warning("chat memory unavailable; answering without history", exc_info=True)
        return None


async def save_turn(session: ChatSession, 
                    request: ChatRequest,
                    response: ChatResponse, 
                    tools_used: list[str]
                    ) -> str | None:
    """Best-effort. Returns the conversation id, or None when nothing was stored."""
    try:
        conversation_id = session.conversation_id
        if conversation_id is None:
            conversation = await session.repo.create(request.message, session.cycle_id)
            conversation_id = ObjectId(conversation.id)
        await session.repo.append_turn(
            conversation_id, request.message, response.reply,
            response.citations, tools_used, session.diagnosis_id,
        )
        return str(conversation_id)
    except Exception:
        logger.warning("chat turn not stored; the reply was still served", exc_info=True)
        return None
