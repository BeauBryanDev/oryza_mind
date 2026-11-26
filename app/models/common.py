from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any

from bson import ObjectId
from pydantic import BeforeValidator, ConfigDict
from pydantic.alias_generators import to_camel

from app.schemas.common import CamelModel


def _id_to_str(value: Any) -> Any:
    return str(value) if isinstance(value, ObjectId) else value


# Stored as ObjectId, exposed as its hex string.
ObjectIdStr = Annotated[str, BeforeValidator(_id_to_str)]


class DocModel(CamelModel):
    """
    Base for every stored document and its write bodies.

    camelCase on the wire, snake_case in Mongo. Unknown fields are ignored, so
    a total sent by the client simply never reaches the document (§0).
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
        extra="ignore",
    )


class Timestamps(DocModel):
    created_at: datetime | None = None
    updated_at: datetime | None = None
