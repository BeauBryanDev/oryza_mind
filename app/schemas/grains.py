from __future__ import annotations

from pydantic import Field

from app.schemas.common import CamelModel

GRAINS_NOTICE = "Estimate from a photo, not a mill grade."


class GrainClassCount(CamelModel):
    name: str
    label: str
    count: int = Field(ge=0)
    # Share of detected grains by count, not by weight.
    percentage: float = Field(ge=0.0, le=100.0)


class GrainResult(CamelModel):
    total_grains: int = Field(ge=0)
    classes: list[GrainClassCount]
    # True when the count reached max_detections: the sample holds at least
    # this many grains, so the total and shares are a floor, not a count.
    saturated: bool
    max_detections: int
    confidence_threshold: float
    # data:image/jpeg;base64, boxes with class and confidence drawn on.
    annotated_image: str
    image_width: int
    image_height: int
    filename: str | None = None
    model_label: str = "YOLO11n (rice grain quality detector)"
    notice: str = GRAINS_NOTICE
