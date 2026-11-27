from __future__ import annotations

from typing import Literal

from pydantic import Field, field_validator

from app.models.farmer import FARMER_MIN_PASSWORD_LENGTH, Farmer
from app.schemas.common import CamelModel
from app.utils.phone import normalize_phone


class FarmerLoginRequest(CamelModel):
    phone: str = Field(min_length=1, max_length=30)
    password: str = Field(min_length=1, max_length=256)

    @field_validator("phone")
    @classmethod
    def _e164(cls, v: str) -> str:
        return normalize_phone(v)


class PasswordChange(CamelModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=FARMER_MIN_PASSWORD_LENGTH, max_length=256)


class FarmerSession(CamelModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    farmer: Farmer
