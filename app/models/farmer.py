from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from app.models.common import DocModel, ObjectIdStr, Timestamps
from app.utils.phone import normalize_phone

FarmerStatus = Literal["active", "locked", "deleted"]
FARMER_MIN_PASSWORD_LENGTH = 8


class Consent(DocModel):
    # Ley 1581 de 2012 (Habeas Data). No registration without it.
    accepted: Literal[True]
    policy_version: str = Field(min_length=1, max_length=40)
    accepted_at: datetime | None = None


class FarmerProfile(DocModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    email: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=200)
    phone: str = Field(min_length=1, max_length=10) 
    municipality: str | None = Field(default=None, max_length=100)
    department: str | None = Field(default=None, max_length=100)


class FarmerProfileUpdate(DocModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=80)
    last_name: str | None = Field(default=None, min_length=1, max_length=80)
    email: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=200)
    municipality: str | None = Field(default=None, max_length=100)
    department: str | None = Field(default=None, max_length=100)


class FarmerSignup(FarmerProfile):
    phone: str
    password: str = Field(min_length=FARMER_MIN_PASSWORD_LENGTH, max_length=256)
    consent: Consent

    @field_validator("phone")
    @classmethod
    def _e164(cls, v: str) -> str:
        return normalize_phone(v)


class Farmer(FarmerProfile, Timestamps):
    """
    The public face of a farmers document. There is deliberately no
    password_hash, failed_logins or token_version field, so no endpoint can
    return them by accident.
    """

    id: ObjectIdStr
    phone_e164: str
    consent: Consent
    status: FarmerStatus = "active"
    last_login_at: datetime | None = None
