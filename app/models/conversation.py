from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.models.common import DocModel, ObjectIdStr, Timestamps
from app.schemas.chat import Citation
"""
Chat memory for logged-in farmers. Short-term: both
collections expire 180 days after the last write by TTL index.
"""

TITLE_LENGTH = 80


class Conversation(Timestamps):
    id: ObjectIdStr
    farmer_id: ObjectIdStr
    cycle_id: ObjectIdStr | None = None
    title: str
    # TTL field: the conversation expires 180 days after its last message.
    last_message_at: datetime


class Message(DocModel):
    id: ObjectIdStr
    conversation_id: ObjectIdStr
    farmer_id: ObjectIdStr
    role: Literal["user", "assistant"]
    content: str
    # Assistant only: provenance metadata, not the passages themselves.
    citations: list[Citation] = Field(default_factory=list)
    diagnosis_id: ObjectIdStr | None = None
    # Tool names only, never their raw output.
    tools_used: list[str] = Field(default_factory=list)
    # TTL field: the message expires 180 days after it was written.
    created_at: datetime


class ConversationDetail(Conversation):
    messages: list[Message] = Field(default_factory=list)


def title_from(message: str) -> str:
    text = " ".join(message.split())
    return text if len(text) <= TITLE_LENGTH else text[: TITLE_LENGTH - 1].rstrip() + "…"
