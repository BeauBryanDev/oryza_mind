from app.routers.admin import router as admin_router
from app.routers.auth import router as auth_router
from app.routers.conversations import router as conversations_router
from app.routers.cycles import router as cycles_router
from app.routers.diagnoses import router as diagnoses_router
from app.routers.follow_ups import router as follow_ups_router
from app.routers.plots import router as plots_router
from app.routers.analysis import router as analysis_router
from app.routers.chat import router as chat_router
from app.routers.grains import router as grains_router
from app.routers.health import router as health_router
from app.routers.offices import router as offices_router
from app.routers.spike import router as spike_router

__all__ = ["admin_router", "auth_router", "conversations_router", "cycles_router", "diagnoses_router", "follow_ups_router", "plots_router", "analysis_router", "chat_router", "grains_router", "health_router", "offices_router", "spike_router"]
