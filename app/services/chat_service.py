
from __future__ import annotations

import logging
import uuid

from app.agent.agent import run_agent
from app.agent.state import AgentState
from app.core.exceptions import AgentError
from app.schemas.analysis import AnalysisResult
from app.schemas.chat import ChatRequest, ChatResponse, ChatTurn, Citation, ProductHit
from app.rag.retriever import RetrievedChunk
from app.schemas.common import PipelineStage
from app.services.farm_context import FarmContext, FarmerProfile
from app.tools import farm_economy_toolset, farmer_profile_tool, office_directory_tool

# Chat turns against the agent, with the current analysis as context. 

logger = logging.getLogger(__name__)


FALLBACK_SUGGESTIONS = [
    "What treatment do you recommend?",
    "How do I prevent this next season?",
    "Is this severe enough to spray now?",
]


def _state_from(analysis: AnalysisResult | None, 
                session_id: str
                ) -> AgentState:
    
    state = AgentState(session_id=session_id, 
                       stage=PipelineStage.ANALYZING)
    
    if analysis and analysis.primary_disease:
        
        p = analysis.primary_disease
        state.disease_name = p.name
        state.diseases = [j.name for j in analysis.diseases]
        state.confidence = p.confidence
        state.severity = analysis.overall_severity
        state.affected_ratio = analysis.overall_affected_ratio
        state.lesion_count = sum(l.lesion_count for l in analysis.diseases)
        
    return state


def _citations(chunks: list[RetrievedChunk]) -> list[Citation]:
    """One citation per chunk the answer was grounded on."""
    return [
        Citation(
            chunk_id=c.chunk_id,
            document_title=c.document_title or c.source_document,
            organization=c.organization,
            page_start=c.page_start,
            source_url=c.source_url,
        )
        for c in chunks
    ]


def run_chat(request: ChatRequest,
             session_id: str,
             history: list[ChatTurn],
             farm: FarmContext | None = None,
             profile: FarmerProfile | None = None,
             ) -> tuple[ChatResponse, list[str]]:
    """One turn with the history the caller chose. Returns the tool names used too."""
    state = _state_from(request.analysis, session_id)
    state.grains = request.grains

    if farm is not None:
        state.farm_context = farm.block
        # Only steers retrieval; a photo sent with this turn always wins.
        state.history_diseases = farm.filter_diseases
        if farm.cycle is not None:
            state.extra_tools = farm_economy_toolset.build(farm.cycle)
    # The farmer's office lookup defaults to the plot's department, else their own.
    department = (farm.department if farm else None) or (profile.department if profile else None)
    state.extra_tools += office_directory_tool.build(department)
    if profile is not None:
        state.extra_tools += farmer_profile_tool.build(profile, farm)

    try:
        reply, chunks = run_agent(request.message, state, history)
        
    except AgentError:
        raise
    
    except Exception as exc:
        
        logger.exception("chat failed")
        raise AgentError(str(exc)) from exc

    if not chunks:
        logger.info("answered with no retrieved context")

    response = ChatResponse(
        reply=reply,
        suggestions=FALLBACK_SUGGESTIONS if request.analysis else None,
        citations=_citations(chunks),
        products=[ProductHit.model_validate(p) for p in state.products],
    )
    return response, state.tools_used


def chat(request: ChatRequest, 
         session_id: str | None = None
         ) -> ChatResponse:
    """The anonymous path: history comes from the request body, nothing is stored."""
    response, _ = run_chat(request, session_id or str(uuid.uuid4()), request.history)
    return response
