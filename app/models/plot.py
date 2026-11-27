from __future__ import annotations

from pydantic import Field

from app.models.common import DocModel, ObjectIdStr, Timestamps


class PlotCreate(DocModel):
    farm_name: str = Field(min_length=1, max_length=120)
    lot_name: str = Field(min_length=1, max_length=120)
    municipality: str | None = Field(default=None, max_length=100)
    department: str | None = Field(default=None, max_length=100)
    # A rural administrative area. Not Distrito, which is the irrigation
    # district and lives on the cycle.
    vereda: str | None = Field(default=None, max_length=100)
    area_hectares: float = Field(gt=0, le=100_000)


class PlotUpdate(DocModel):
    farm_name: str | None = Field(default=None, min_length=1, max_length=120)
    lot_name: str | None = Field(default=None, min_length=1, max_length=120)
    municipality: str | None = Field(default=None, max_length=100)
    department: str | None = Field(default=None, max_length=100)
    vereda: str | None = Field(default=None, max_length=100)
    # Changing it never touches an existing cycle, which keeps its snapshot.
    area_hectares: float | None = Field(default=None, gt=0, le=100_000)
    archived: bool | None = None


class Plot(PlotCreate, Timestamps):
    id: ObjectIdStr
    farmer_id: ObjectIdStr
    archived: bool = False
