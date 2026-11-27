from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.core.config import CLASS_NAMES
from app.models.common import DocModel, ObjectIdStr, Timestamps
from app.schemas.common import SeverityLevel
"""
One /analyze or /spike run by a logged-in farmer.

Numbers only. No field here can hold an image, an overlay, a data URI or a
URL, and the generated recommendations are not kept: they are model output,
not detection numbers.
"""

# The six canonical strings, verbatim. History feeds the Weaviate class filter
#So the CV->RAG invariant holds for stored records too.
DiseaseClass = Literal[CLASS_NAMES]  # type: ignore[valid-type]
Verdict = Literal["unreviewed", "confirmed", "disputed"]


class LeafFinding(DocModel):
    name: DiseaseClass
    confidence: float = Field(ge=0.0, le=1.0)
    lesion_count: int = Field(ge=0)
    affected_ratio: float = Field(ge=0.0, le=1.0)
    severity: SeverityLevel


class LeafRecord(DocModel):
    findings: list[LeafFinding] = Field(default_factory=list)
    # Lesion ratio per image, in upload order.
    image_ratios: list[float] = Field(default_factory=list)
    # The trend value. Lesion pixels over frame pixels, so a closer or wider
    # photo moves it: indicative, never proof a treatment worked.
    max_image_ratio: float = Field(ge=0.0, le=1.0)
    severity: SeverityLevel


class PanicleRecord(DocModel):
    overall_label: Literal["HEALTHY", "UNHEALTHY"]
    # Raw sigmoid per image, P(unhealthy).
    unhealthy_scores: list[float] = Field(default_factory=list)
    uncertain_count: int = Field(ge=0)


class Diagnosis(Timestamps):
    id: ObjectIdStr
    farmer_id: ObjectIdStr
    cycle_id: ObjectIdStr | None = None
    plot_id: ObjectIdStr | None = None
    kind: Literal["leaf", "panicle"]
    # Server time of the run, never client-supplied.
    taken_at: datetime
    days_after_sowing: int | None = None
    image_count: int = Field(ge=1)
    # So a retrain never mixes two models' readings into one trend.
    model: str
    leaf: LeafRecord | None = None
    panicle: PanicleRecord | None = None
    # The leaf model was right 6 times in 10 on field photos. A disputed
    # diagnosis stays in the log but never drives retrieval or a follow-up.
    farmer_verdict: Verdict = "unreviewed"
    farmer_note: str | None = Field(default=None, max_length=500)


class DiagnosisReview(DocModel):
    farmer_verdict: Literal["confirmed", "disputed"]
    farmer_note: str | None = Field(default=None, max_length=500)
