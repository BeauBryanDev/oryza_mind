from __future__ import annotations

import logging

from fastapi import APIRouter, Request, Response
from starlette.concurrency import run_in_threadpool

from app.core.exceptions import InvalidImageError
from app.routers.deps import OptionalFarmerId
from app.routers.uploads import collect_images, form_text
from app.schemas.analysis import AnalysisResult
from app.services import diagnosis_log
from app.services.analysis_service import MAX_IMAGES, analyze

logger = logging.getLogger(__name__)

router = APIRouter(tags=["analysis"])

DIAGNOSIS_HEADER = "X-Diagnosis-Id"


@router.post("/analyze", response_model=AnalysisResult)
async def analyze_images(request: Request, 
                         response: Response, 
                         farmer_id: OptionalFarmerId
                         ) -> AnalysisResult:
    
    images = await collect_images(request, MAX_IMAGES)
    
    if not images:
        raise InvalidImageError("No image was uploaded.")
    # Anonymous visitors get None here and the path below is exactly v2.
    target = await diagnosis_log.prepare(farmer_id, await form_text(request, diagnosis_log.CYCLE_FIELD))
    #TODO: IT IS TAKING LONG TIME, I MUST SEE WHY IS DELAYED
    logger.info("analyze: %d image(s)", len(images))
    # ONNX inference plus a Gemini call. Blocking, so off the event loop.
    result = await run_in_threadpool(analyze, images)

    if target is not None:
        # A header, not a body field, so the response shape stays identical.
        diagnosis_id = await diagnosis_log.record_leaf(target, result, len(images))
        if diagnosis_id:
            response.headers[DIAGNOSIS_HEADER] = diagnosis_id

    return result
