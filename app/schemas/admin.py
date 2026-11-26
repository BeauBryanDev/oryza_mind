from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import ConfigDict, Field

from app.schemas.common import CamelModel


class AdminLoginRequest(CamelModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class TokenResponse(CamelModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


class DatasetSummary(CamelModel):
    id: str
    version: int
    source_note: str | None = None
    updated_at: datetime | None = None
    updated_by: str | None = None


class DatasetDetail(DatasetSummary):
    payload: dict[str, Any]


class DatasetWrite(CamelModel):
    payload: dict[str, Any]
    source_note: str = Field(min_length=1, max_length=500)
    # The version the admin read. Omit only when creating a dataset.
    version: int | None = None


class DatasetWriteResult(CamelModel):
    id: str
    version: int | None
    written: bool
    report: dict[str, Any]


class ProductWrite(CamelModel):
    # extra="forbid" is the price guard: a body with priceMin, price or
    # currency is a 422, not a silently dropped field. We inform, we do not sell.
    model_config = ConfigDict(extra="forbid")

    source: Literal["invesa", "precisagro", "fedearroz"]
    name: str = Field(min_length=1, max_length=200)
    category: Literal["fungicida", "herbicida", "insecticida"] | None = None
    active_ingredient: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=4000)
    product_url: str | None = Field(default=None, max_length=500)
    technical_sheet_url: str | None = Field(default=None, max_length=500)
    safety_sheet_url: str | None = Field(default=None, max_length=500)
    scraped_at: str | None = None


class ProductOut(ProductWrite):
    model_config = ConfigDict(extra="ignore")

    id: str
    updated_at: datetime | None = None
    updated_by: str | None = None
