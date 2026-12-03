from __future__ import annotations

import logging
import uuid

from fastapi import APIRouter, Header, Response
from starlette.concurrency import run_in_threadpool

from app.routers.deps import OptionalFarmerId
from app.schemas.chat import ChatRequest, ChatResponse
from app.db.client import get_db
from app.services import chat_memory, farm_context
from app.services.chat_service import chat as chat_service
from app.services.chat_service import run_chat

logger = logging.getLogger(__name__)

router = APIRouter(tags=["chat"])
"""POST /chat. One agent turn, with the prior analysis as context."""

CONVERSATION_HEADER = "X-Conversation-Id"


@router.post("/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    response: Response,
    farmer_id: OptionalFarmerId,
    session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> ChatResponse:
    
    logger.info("chat: %d chars, analysis=%s, grains=%s",
                len(request.message),
                request.analysis is not None,
                request.grains is not None)

    if farmer_id is None:
        # Anonymous visitors: exactly as they were before. 
        # History from the body, nothing stored.
        # The agent chain is synchronous, and so is the embedding call inside its
        # retrieval tool.
        return await run_in_threadpool(chat_service, request, session_id)

    # A logged-in farmer: history only from storage, never from the body.
    session = await chat_memory.open_session(farmer_id, request)
    history = session.history if session else []
    sid = str(session.conversation_id) if session and session.conversation_id else session_id or str(uuid.uuid4())

    # Farm context is a forced chain step, like retrieval: built in code, not chosen by the model.
    farm = None
    if session is not None:
        farm = await farm_context.build(get_db(), farmer_id, session.cycle_id)
        if farm is not None and session.cycle_id is None and session.conversation_id is None:
            # A new chat on the farmer's single active cycle is linked to it.
            session.cycle_id = farm.cycle_id
    # Skipped with the farm context when Mongo is down: never a client-supplied value.
    profile = await farm_context.farmer_profile(get_db(), farmer_id) if session is not None else None
    result, tools_used = await run_in_threadpool(run_chat, request, sid, history, farm, profile)

    if session is not None:
        conversation_id = await chat_memory.save_turn(session, request, result, tools_used)
        if conversation_id:
            # A header, not a body field, so the response shape stays identical.
            response.headers[CONVERSATION_HEADER] = conversation_id
    
    # Return the result, with no history in the body. 
    # The client can fetch it from storage if needed.        
    return result
