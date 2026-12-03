
from __future__ import annotations

import logging

from fastapi import APIRouter
from starlette.concurrency import run_in_threadpool

from app import __version__
# load vision model, spike model and weaviate client
from app.db import client as mongo
from app.core.load_grains_model import is_grains_model_available
from app.core.load_spike_model import is_spike_model_available
from app.core.load_tabular_models import ( is_crop_model_available,
                                          is_fertilizer_model_available,
                                          is_plant_health_model_available )
from app.core.load_vision_model import is_model_available
from app.rag.vectorstore import get_client
from app.schemas.common import HealthResponse

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])


def _weaviate_ready() -> bool:
    try:
        return get_client().is_ready()
    
    except Exception:
        logger.warning("weaviate not reachable", exc_info=True)
        return False


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    # Both checks touch blocking clients, and the Weaviate one is a network
    # round trip. Always 200: the payload reports degradation.
    model_loaded = await run_in_threadpool(is_model_available)
    spike_model_loaded = await run_in_threadpool(is_spike_model_available)
    grains_model_loaded = await run_in_threadpool(is_grains_model_available)
    weaviate_ready = await run_in_threadpool(_weaviate_ready)
    fertilizer_model_loaded = await run_in_threadpool(is_fertilizer_model_available)
    crop_model_loaded = await run_in_threadpool(is_crop_model_available)
    plant_health_model_loaded = await run_in_threadpool(is_plant_health_model_available)
    mongo_ready = await mongo.ping()

    return HealthResponse(
        status="ok" if (model_loaded and weaviate_ready) else "degraded",
        version=__version__,
        model_loaded=model_loaded,
        weaviate_ready=weaviate_ready,
        spike_model_loaded=spike_model_loaded,
        grains_model_loaded=grains_model_loaded,
        fertilizer_model_loaded=fertilizer_model_loaded,
        crop_model_loaded=crop_model_loaded,
        plant_health_model_loaded=plant_health_model_loaded,
        mongo_ready=mongo_ready,
    )
