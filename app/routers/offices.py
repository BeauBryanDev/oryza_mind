from __future__ import annotations

from typing import Literal

from fastapi import APIRouter

from app.core.exceptions import OryzaError
from app.schemas.common import CamelModel
from app.tools.office_directory_tool import office_rows
"""GET /fedearroz/offices. Public contact data: no token, no model, no Mongo needed."""

router = APIRouter(prefix="/fedearroz", tags=["fedearroz"])


class DirectoryUnavailableError(OryzaError):
    """The FEDEARROZ office directory is not available right now."""

    status_code = 503
    code = "directory_unavailable"


class OfficeOut(CamelModel):
    name: str
    kind: Literal["seccional", "centro_experimental"]
    # The centre or office name before the town, e.g. 'Las Lagunas'; null for a plain seccional.
    place: str | None
    town: str
    # Official spelling, e.g. 'La Guajira' where the booklet writes 'Guajira'.
    department: str
    address: str
    phones: list[str]


@router.get("/offices", response_model=list[OfficeOut])
def list_offices() -> list[OfficeOut]:
    rows = office_rows()
    if not rows:
        raise DirectoryUnavailableError()
    return [OfficeOut.model_validate(r) for r in rows]
