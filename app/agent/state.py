
from __future__ import annotations

from dataclasses import dataclass, field

from app.rag.retriever import RetrievedChunk
from app.schemas.chat import GrainSummary
from app.schemas.common import PipelineStage, SeverityLevel

"""Agent state carried through one analysis or chat turn."""

@dataclass
class AgentState:
    
    session_id: str
    stage: PipelineStage = PipelineStage.IDLE

    disease_name: str | None = None
    diseases: list[str] = field(default_factory=list)
    confidence: float | None = None
    severity: SeverityLevel | None = None
    affected_ratio: float | None = None
    lesion_count: int = 0
    # Retrieved chunks the model grounded on this turn, deduplicated by id.
    retrieved: list[RetrievedChunk] = field(default_factory=list)
    # Catalogue rows the product tool returned this turn, deduplicated by id.
    products: list[dict] = field(default_factory=list)
    # Names of the tools that ran this turn, for the chat log. Never their output.
    tools_used: list[str] = field(default_factory=list)
    # Logged-in farmers only (Mongo_Schema.md §12.5). A record built in code,
    # never a source: it produces no citation and grounds nothing.
    farm_context: str | None = None
    # Classes from a recent, undisputed diagnosis on the farmer's cycle. They
    # steer retrieval when no photo came with this turn; they are not a photo.
    history_diseases: list[str] = field(default_factory=list)
    # Latest grain check. Kept apart from the disease fields so it can never
    # reach target_diseases or the Weaviate filter.
    grains: GrainSummary | None = None
    # Per-turn string tools bound beside TOOLS, e.g. the farm economy closures.
    extra_tools: list = field(default_factory=list)
    answer: str | None = None
    error: str | None = None

    @property
    def has_diagnosis(self) -> bool:
        
        return self.disease_name is not None

    @property
    def target_diseases(self) -> list[str]:
        """Every class to retrieve for. Falls back to the dominant one."""
        if self.diseases:
            
            return self.diseases
        
        if self.disease_name:

            return [self.disease_name]

        # A photo this turn always wins over the remembered diagnosis.
        return list(self.history_diseases)

    @property
    def is_coinfection(self) -> bool:
        
        return len(self.target_diseases) > 1

    @property
    def is_low_confidence(self) -> bool:
        """Below this the identification is reported as uncertain, not asserted."""
        return self.confidence is not None and self.confidence < 0.45
 
    def fail(self, message: str) -> "AgentState":
        
        self.stage = PipelineStage.ERROR
        self.error = message
        
        return self
