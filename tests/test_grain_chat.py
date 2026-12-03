from __future__ import annotations

import pytest
from langchain_core.messages import AIMessage
from pydantic import ValidationError

import app.agent.agent as agent_mod
from app.agent.prompts import grain_context
from app.agent.state import AgentState
from app.rag.retriever import RetrievalResult
from app.schemas.chat import ChatRequest, GrainSummary

CLASSES = [
    {"name": "High_Quality_Rice", "label": "High quality", "count": 11, "percentage": 3.9},
    {"name": "Medium_Quality_Rice", "label": "Medium quality", "count": 135, "percentage": 47.7},
    {"name": "Small_Broken_Rice", "label": "Broken", "count": 137, "percentage": 48.4},
]


def _summary(**kw) -> GrainSummary:
    return GrainSummary.model_validate(
        {"totalGrains": 283, "saturated": False, "maxDetections": 300, "classes": CLASSES} | kw
    )


def test_context_carries_the_counts_and_the_estimate_caveat():
    block = grain_context(AgentState(session_id="s", grains=_summary()))
    assert "283 grains" in block and "Broken: 137 (48.4%)" in block
    assert "not a mill grade" in block and "not a disease finding" in block
    assert grain_context(AgentState(session_id="s")) is None


def test_a_saturated_count_is_called_a_floor():
    block = grain_context(AgentState(session_id="s", grains=_summary(totalGrains=300, saturated=True)))
    assert "at least 300 grains" in block


def test_unknown_grain_class_is_rejected():
    bad = [{"name": "Leaf_Blast", "label": "x", "count": 1, "percentage": 100.0}]
    with pytest.raises(ValidationError):
        ChatRequest.model_validate({"message": "hi", "grains": {"totalGrains": 1, "maxDetections": 300, "classes": bad}})


def test_grains_reach_the_prompt_but_never_the_disease_filter(monkeypatch):
    filters, prompts = [], []

    def fake_retrieve(query, disease_name, intent, top_k):
        filters.append(disease_name)
        return RetrievalResult(chunks=[], query=query, disease_name=disease_name, intent=intent)

    class FakeLLM:
        def bind_tools(self, tools):
            return self

        def invoke(self, messages):
            prompts.append(messages[0].content)
            return AIMessage(content="ok")

    monkeypatch.setattr(agent_mod, "retrieve", fake_retrieve)
    monkeypatch.setattr(agent_mod, "get_llm", lambda: FakeLLM())
    agent_mod.run_agent("why so many broken grains?", AgentState(session_id="s", grains=_summary()))

    assert filters == [None]
    assert "Broken: 137 (48.4%)" in prompts[0]
