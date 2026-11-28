from __future__ import annotations

import hashlib
import logging
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from bson import ObjectId

from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.db.client import get_db
from app.db.repositories.diagnoses import DiagnosisRepository
from app.models.diagnosis import LeafFinding, LeafRecord, PanicleRecord
from app.schemas.analysis import AnalysisResult
from app.schemas.common import severity_from_area
from app.schemas.spike import SpikeResult
from app.services import follow_up_rules
"""
The diagnosis log for logged-in farmers users.

Best-effort end to end: an anonymous run never reaches this module, and a
logged-in run whose write fails still returns its result. Only a cycleId the
farmer does not own stops the request, as a 404.
"""

logger = logging.getLogger(__name__)

CYCLE_FIELD = "cycleId"


@dataclass(frozen=True)
class DiagnosisTarget:
    farmer_id: ObjectId
    cycle: dict | None


@lru_cache
def model_id(path: Path) -> str:
    """File stem plus a content hash, so a retrain under the same name is a new series."""
    try:
        digest = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
    except OSError:
        return path.stem
    return f"{path.stem}@{digest}"


def leaf_record(result: AnalysisResult) -> LeafRecord:
    # Built field by field from the numbers. segmentations carries base64
    # overlays and is never copied.
    ratios = [s.affected_ratio for s in sorted(result.segmentations, key=lambda s: s.image_index)]
    worst = max(ratios, default=0.0)
    return LeafRecord(
        findings=[
            LeafFinding(
                name=f.name,
                confidence=f.confidence,
                lesion_count=f.lesion_count,
                affected_ratio=f.affected_ratio,
                severity=f.severity,
            )
            for f in result.diseases
        ],
        image_ratios=ratios,
        max_image_ratio=worst,
        severity=severity_from_area(worst),
    )


def panicle_record(result: SpikeResult) -> PanicleRecord:
    predictions = sorted(result.predictions, key=lambda p: p.image_index)
    return PanicleRecord(
        overall_label=result.overall_label.value,
        unhealthy_scores=[p.unhealthy_score for p in predictions],
        uncertain_count=sum(1 for p in predictions if p.uncertain),
    )


async def prepare(farmer_id: ObjectId | None, 
                  cycle_id: str | None
                  ) -> DiagnosisTarget | None:
    """
    Decide, before inference, whether this run will be logged.

    None means no write: anonymous, no database, a deleted account, or Mongo
    unreachable. Raises NotFoundError only for a cycle the farmer does not own.
    """
    if farmer_id is None:
        return None
    
    db = get_db()
    
    if db is None:
        return None
    
    try:
        farmer = await db.farmers.find_one({"_id": farmer_id}, {"status": 1})
        if farmer is None or farmer.get("status") != "active":
            return None
        
        cycle = None
        if cycle_id:
            cycle = await DiagnosisRepository(db, farmer_id).cycle_link(cycle_id)
            
        return DiagnosisTarget(farmer_id, cycle)
    
    except NotFoundError:
        raise
    
    except Exception:
        logger.warning("diagnosis log unavailable; serving the run without it", exc_info=True)
        return None


async def record_leaf(target: DiagnosisTarget, 
                      result: AnalysisResult, 
                      image_count: int
                      ) -> str | None:
    
    return await _write(target, kind="leaf",
                        image_count=image_count,
                        model=model_id(get_settings().yolo_model_path), 
                        leaf=leaf_record(result))


async def record_panicle(target: DiagnosisTarget,
                         result: SpikeResult, 
                         image_count: int
                         ) -> str | None:
    
    return await _write(target, kind="panicle", 
                        image_count=image_count,
                        model=model_id(get_settings().spike_model_path), 
                        panicle=panicle_record(result))


# Helpers for the follow-up rules, which are best-effort and never block a run.

async def _write(target: DiagnosisTarget, **record) -> str | None:
    
    db = get_db()
    
    if db is None:
        return None
    try:
        diagnosis = await DiagnosisRepository(db, target.farmer_id).create(cycle=target.cycle, **record)
    except Exception:
        logger.warning("diagnosis write failed; the result was still served", exc_info=True)
        return None
    # Best-effort in its own right; a rule failure never loses the record.
    await follow_up_rules.on_diagnosis(db, diagnosis)
    
    return diagnosis.id
