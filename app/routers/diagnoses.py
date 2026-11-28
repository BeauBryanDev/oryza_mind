from __future__ import annotations

from fastapi import APIRouter, Query, Response

from app.db.repositories.diagnoses import MAX_LIST
from app.models.diagnosis import Diagnosis, DiagnosisReview
from app.routers.deps import Db, Diagnoses
from app.services import follow_up_rules
"""A farmer's own diagnosis history, and their verdict on each reading."""

router = APIRouter(prefix="/diagnoses", tags=["diagnoses"])


@router.get("", response_model=list[Diagnosis])
async def list_diagnoses(
    diagnoses: Diagnoses,
    cycle_id: str | None = Query(default=None, alias="cycleId"),
    limit: int = Query(default=50, ge=1, le=MAX_LIST),
) -> list[Diagnosis]:
    return await diagnoses.list(cycle_id, limit)


@router.get("/{diagnosis_id}", response_model=Diagnosis)
async def get_diagnosis(diagnosis_id: str, 
                        diagnoses: Diagnoses
                        ) -> Diagnosis:
    return await diagnoses.get(diagnosis_id)


@router.patch("/{diagnosis_id}", response_model=Diagnosis)
async def review_diagnosis(diagnosis_id: str,
                           body: DiagnosisReview, 
                           diagnoses: Diagnoses, db: Db
                           ) -> Diagnosis:
    # confirmed or disputed. A disputed reading stays in the log but never
    # drives retrieval or a follow-up.
    diagnosis = await diagnoses.review(diagnosis_id, body)
    await follow_up_rules.on_review(db, diagnosis)
    return diagnosis


@router.delete("/{diagnosis_id}", status_code=204)
async def delete_diagnosis(diagnosis_id: str,
                           diagnoses: Diagnoses
                           ) -> Response:
    await diagnoses.delete(diagnosis_id)
    return Response(status_code=204)
