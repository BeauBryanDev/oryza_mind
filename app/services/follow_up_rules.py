from __future__ import annotations

import logging
import re
import unicodedata
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from app.core.exceptions import NotFoundError
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import CLASS_NAMES, get_settings
from app.db.repositories._base import utcnow
from app.db.repositories.follow_ups import FollowUpRepository
from app.models.cycle import ProductiveCycle
from app.models.diagnosis import Diagnosis
"""
Server rules that open, move and close follow-ups.

Never the LLM. Every entry point is best-effort: a follow-up failing must not
fail the diagnosis or the cycle save that triggered it.
"""

logger = logging.getLogger(__name__)

# Free-text fungicide targets the farmer may type, folded to ASCII lowercase.
# Only unambiguous names: a miss opens no reminder, a wrong match opens one for
# the wrong disease. Diseases outside the six classes never match (the same
# never-force-fit rule as the corpus).
TARGET_ALIASES: dict[str, str] = {
    "bacterial leaf blight": "Bacterial_Leaf_Blight",
    "anublo bacterial": "Bacterial_Leaf_Blight",
    "anublo bacteriano": "Bacterial_Leaf_Blight",
    "tizon bacteriano": "Bacterial_Leaf_Blight",
    "brown spot": "Brown_Spot",
    "mancha parda": "Brown_Spot",
    "mancha cafe": "Brown_Spot",
    "leaf blast": "Leaf_Blast",
    "piricularia": "Leaf_Blast",
    "pyricularia": "Leaf_Blast",
    "quemazon": "Leaf_Blast",
    "narrow brown leaf spot": "Narrow_Brown",
    "narrow brown": "Narrow_Brown",
    "mancha lineal": "Narrow_Brown",
    "tungro": "Rice_Tungro",
    "sheath blight": "Sheath_Blight",
    "anublo de la vaina": "Sheath_Blight",
    "tizon de la vaina": "Sheath_Blight",
    "rhizoctonia": "Sheath_Blight",
}
for _name in CLASS_NAMES:
    TARGET_ALIASES.setdefault(_name.lower().replace("_", " "), _name)

# Neck blast is a panicle disease. The Neck Blast -> Leaf_Blast mapping is
# still unconfirmed (CLAUDE.md open item 4), so these words block the leaf
# match rather than open a leaf re-check for a panicle problem.
PANICLE_WORDS = ("neck", "cuello", "panicle", "panicula", "espiga", "grano", "grain")
# Pathogen-level names cover leaf and neck blast alike; an explicit
# "leaf blast" is never blocked.
AMBIGUOUS_BLAST = frozenset({"piricularia", "pyricularia", "quemazon"})


def _fold(text: str) -> str:
    """Fold to ASCII lowercase, spaces only, no punctuation or diacritics."""
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower().replace("_", " ")
    return re.sub(r"[^a-z ]+", " ", text)


def target_diseases(target: str | None) -> list[str]:
    """classes named in a target, longest alias first, whole words only."""
    if not target:
        return []
    
    text = f" {' '.join(_fold(target).split())} "
    panicle = any(f" {w} " in text for w in PANICLE_WORDS)
    found: list[str] = []
    
    for alias in sorted(TARGET_ALIASES, key=len, reverse=True):
        if f" {alias} " in text:
            name = TARGET_ALIASES[alias]
            if alias in AMBIGUOUS_BLAST and panicle:
                continue
            
            if name not in found:
                found.append(name)
            text = text.replace(f" {alias} ", "  ")
            
    return found


def _day_start(day) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=timezone.utc)


def _detected(diagnosis: Diagnosis) -> list[str | None]:
    
    if diagnosis.kind == "leaf" and diagnosis.leaf is not None:
        return [f.name for f in diagnosis.leaf.findings]
    
    if diagnosis.kind == "panicle" and diagnosis.panicle is not None:
        return [None] if diagnosis.panicle.overall_label == "UNHEALTHY" else []
    
    return []


async def _open_for_diagnosis(repo: FollowUpRepository, 
                              diagnosis: Diagnosis
                              ) -> int:
    
    due = diagnosis.taken_at + timedelta(days=get_settings().followup_recheck_days_detection)
    opened = 0
    for disease in _detected(diagnosis):
        if await repo.source_seen("diagnosis", diagnosis.id, disease):
            continue
        
        opened += await repo.open(ObjectId(diagnosis.cycle_id), 
                                  disease, "recheck_after_detection",
                                  "diagnosis", diagnosis.id, due)
        
    return opened


async def on_diagnosis(db: AsyncDatabase, 
                       diagnosis: Diagnosis
                       ) -> None:
    """Close re-checks this run satisfies, then open one per disease it detected."""
    if diagnosis.cycle_id is None:
        return
    try:
        repo = FollowUpRepository(db, diagnosis.farmer_id)
        closed = await repo.close_due(ObjectId(diagnosis.cycle_id),
                                      diagnosis.kind == "leaf",
                                      ObjectId(diagnosis.id),
                                      diagnosis.taken_at)
        # Unreviewed opens a re-check; only a dispute stops it (see on_review).
        opened = await _open_for_diagnosis(repo, diagnosis)
        if closed or opened:
            logger.info("follow-ups for diagnosis %s: %d closed, %d opened",
                        diagnosis.id, closed, opened)
    except NotFoundError:
        logger.warning("follow-up rules failed for diagnosis %s: cycle %s not found",
                       diagnosis.id, diagnosis.cycle_id)
    except Exception:
        logger.warning("follow-up rules failed for diagnosis %s", 
                       diagnosis.id, exc_info=True)


async def on_review(db: AsyncDatabase, 
                    diagnosis: Diagnosis
                    ) -> None:
    """A disputed reading never drives a follow-up; confirming one restores it."""
    if diagnosis.cycle_id is None:
        return
    try:
        repo = FollowUpRepository(db, diagnosis.farmer_id)
        if diagnosis.farmer_verdict == "disputed":
            await repo.dismiss_from_source("diagnosis", diagnosis.id)
            
        elif diagnosis.farmer_verdict == "confirmed":
            await _open_for_diagnosis(repo, diagnosis)
            
    except Exception:
        logger.warning("follow-up rules failed on review of %s",
                       diagnosis.id, exc_info=True)


async def on_phytosanitary(db: AsyncDatabase, 
                           cycle: ProductiveCycle
                           ) -> None:
    """A fungicide whose target names a disease opens a re-check after treatment."""
    try:
        repo = FollowUpRepository(db, cycle.farmer_id)
        days = timedelta(days=get_settings().followup_recheck_days_treatment)
        
        for application in cycle.phytosanitary:
            if application.category != "fungicida":
                continue
            
            source_id = f"{cycle.id}:{application.application_number}"
            applied = _day_start(application.date) if application.date else utcnow()
            
            for disease in target_diseases(application.target):
                if await repo.source_seen("phytosanitary", source_id, disease):
                    continue
                args = (ObjectId(cycle.id), disease, 
                        "recheck_after_treatment",
                        "phytosanitary", 
                        source_id,
                        applied + days)
                # A pending detection re-check is superseded: after a fungicide,
                # the date that matters is the post-treatment one.
                if not await repo.retarget_pending(*args):
                    await repo.open(*args)
                    
    except Exception:
        logger.warning("follow-up rules failed for cycle %s", 
                       cycle.id, exc_info=True)
