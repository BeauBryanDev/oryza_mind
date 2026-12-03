from __future__ import annotations

from datetime import datetime, timezone

from bson import ObjectId
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.agent import agent as agent_mod
from app.agent.state import AgentState
from app.models.cycle import ProductiveCycle
from app.services.cycle_totals import recompute
from app.services.farm_context import render
from app.tools import farm_economy_toolset as fe

NOW = datetime(2026, 12, 1, tzinfo=timezone.utc)


def _cycle(sale: dict | None = None) -> ProductiveCycle:
    cycle = ProductiveCycle(
        id=str(ObjectId()), farmer_id=str(ObjectId()), plot_id=str(ObjectId()),
        info={"year": 2026, "semester": "I", "system": "riego", "areaHectares": 2},
        sowing={"sowingDate": "2026-03-01", "variety": "Fedearroz 67"},
        irrigation={"charges": [{"concept": "Tarifa distrito", "chargeType": "tarifa_fija", "amountPerHaCop": 684_902}]},
        sale=sale or {},
    )
    recompute(cycle, NOW)
    return cycle


def test_tools_take_no_ids_and_figures_come_formatted():
    tools = fe.build(_cycle())
    assert {t.name for t in tools} == {fe.ECONOMICS_TOOL_NAME, fe.BENCHMARK_TOOL_NAME}
    for tool in tools:
        assert tool.args == {}, tool.name
    text = tools[0].func()
    assert "1.369.804 COP" in text and "Riego: 1.369.804 COP / 684.902 COP" in text
    # No sale recorded: every sale-derived figure says so, never 0.
    for label in ("Gross income", "Net profit", "Cost per tonne"):
        assert f"{label}: not recorded" in text


def test_a_loss_is_reported_and_money_stays_out_of_the_block():
    cycle = _cycle({"tonsPerLot": 1, "salePricePerTonCop": 1_000_000})
    assert "Net profit: -369.804 COP (a loss)" in fe.cycle_economics(cycle)
    block = render(cycle, None, [], [], NOW)
    assert "369" not in block and "COP" not in block


def test_consent_floor_holds_and_the_closure_dispatches(monkeypatch):
    bound: list[list[str]] = []
    replies = iter([
        AIMessage(content="", tool_calls=[{"name": "search_agrochemical_products", "args": {}, "id": "c0"}]),
        AIMessage(content="ok"),
        AIMessage(content="", tool_calls=[{"name": fe.ECONOMICS_TOOL_NAME, "args": {}, "id": "c1"}]),
        AIMessage(content="ok"),
    ])

    class FakeLLM:
        def bind_tools(self, tools):
            bound.append([t.name for t in tools])
            return self

        def invoke(self, messages):
            return next(replies)

    monkeypatch.setattr(agent_mod, "get_llm", lambda: FakeLLM())
    state = AgentState(session_id="s", extra_tools=fe.build(_cycle()))

    # First turn: the farmer's own economy tools and the office lookup are bound,
    # and a call to a gated shared tool is refused rather than run.
    first = [HumanMessage(content="hola")]
    agent_mod._generate_with_tools(first, state, allow_tools=False)
    assert sorted(bound[0]) == sorted([fe.ECONOMICS_TOOL_NAME, fe.BENCHMARK_TOOL_NAME,
                                       *(t.name for t in agent_mod.FIRST_TURN_TOOLS)])
    refused = next(m for m in first if isinstance(m, ToolMessage))
    assert refused.content.startswith("Unknown tool") and state.tools_used == []

    messages = [HumanMessage(content="cuanto he gastado")]
    agent_mod._generate_with_tools(messages, state, allow_tools=True)
    assert fe.ECONOMICS_TOOL_NAME in bound[1] and len(bound[1]) == len(agent_mod.TOOLS) + 2
    result = next(m for m in messages if isinstance(m, ToolMessage))
    assert "1.369.804 COP" in result.content
    assert state.tools_used == [fe.ECONOMICS_TOOL_NAME]


def test_anonymous_first_turn_binds_only_the_office_lookup(monkeypatch):
    calls = []

    class FakeLLM:
        def bind_tools(self, tools):
            calls.append(tools)
            return self

        def invoke(self, messages):
            return AIMessage(content="ok")

    monkeypatch.setattr(agent_mod, "get_llm", lambda: FakeLLM())
    agent_mod._generate_with_tools([HumanMessage(content="hola")], AgentState(session_id="s"), allow_tools=False)
    assert [[t.name for t in tools] for tools in calls] == [["find_fedearroz_office"]]
