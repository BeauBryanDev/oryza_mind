from __future__ import annotations

from pydantic import Field, field_validator

from app.models.common import DocModel, ObjectIdStr, Timestamps
from app.utils.phone import normalize_phone


class _PhoneMixin(DocModel):

    @field_validator("phone_e164", check_fields=False)
    @classmethod
    def _e164(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v else None


class CollaboratorCreate(_PhoneMixin):
    # Third parties' personal data: shown to the owning farmer only, never
    # used to contact anyone, deleted with the farmer.
    name: str = Field(min_length=1, max_length=120)
    phone_e164: str | None = Field(default=None, max_length=30)
    role: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=500)


class CollaboratorUpdate(_PhoneMixin):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    phone_e164: str | None = Field(default=None, max_length=30)
    role: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=500)


class Collaborator(CollaboratorCreate, Timestamps):
    id: ObjectIdStr
    farmer_id: ObjectIdStr
