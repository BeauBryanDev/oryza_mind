from __future__ import annotations

import logging

from fastapi import APIRouter, Request
from starlette.concurrency import run_in_threadpool

from app.core.exceptions import InvalidImageError
from app.routers.uploads import collect_images
from app.schemas.grains import GrainResult
from app.services.rice_grains import MAX_IMAGES, analyze_grains

logger = logging.getLogger(__name__)

router = APIRouter(tags=["grains"])


@router.post("/grains", response_model=GrainResult)
async def grains(request: Request) -> GrainResult:
    images = await collect_images(request, MAX_IMAGES)
    if not images:
        raise InvalidImageError("No image was uploaded.")

    data, filename = images[0]
    # ONNX inference only, no LLM call, but still blocking.
    return await run_in_threadpool(analyze_grains, data, filename)
