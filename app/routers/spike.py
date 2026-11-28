from __future__ import annotations

import logging

from fastapi import APIRouter, Request, Response
from starlette.concurrency import run_in_threadpool

from app.core.exceptions import InvalidImageError
from app.routers.analysis import DIAGNOSIS_HEADER
from app.routers.deps import OptionalFarmerId
from app.routers.uploads import collect_images, form_text
from app.schemas.spike import SpikeResult
from app.services import diagnosis_log
from app.services.spike_service import MAX_IMAGES, classify

logger = logging.getLogger(__name__)

router = APIRouter(tags=["spike"])

# Make sure the CNN model is loaded .
@router.post("/spike", response_model=SpikeResult)
async def classify_spikes(request: Request, 
                          response: Response, 
                          farmer_id: OptionalFarmerId
                          ) -> SpikeResult:
    
    images = await collect_images(request, MAX_IMAGES)
    
    if not images:
        
        raise InvalidImageError("No image was uploaded.")

    target = await diagnosis_log.prepare(farmer_id, await form_text(request, diagnosis_log.CYCLE_FIELD))
    logger.info("spike: %d image(s)", len(images))
    # ONNX inference only, no LLM call, but still blocking.
    result = await run_in_threadpool(classify, images)

    if target is not None:
        diagnosis_id = await diagnosis_log.record_panicle(target, result, len(images))
        if diagnosis_id:
            response.headers[DIAGNOSIS_HEADER] = diagnosis_id

    return result
