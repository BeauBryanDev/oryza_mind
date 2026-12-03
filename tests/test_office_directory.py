from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.agent import agent as agent_mod
from app.agent.state import AgentState
from app.core.exceptions import OryzaError
from app.main import oryza_error_handler
from app.routers import offices
from app.services.content_validation import DatasetInvalid, validate_dataset
from app.tools import office_directory_tool as od


def test_spellings_fold_to_one_department():
    assert od.department_of("La Guajira") == od.department_of("guajira") == "La Guajira"
    assert od.department_of("Bogota") == od.department_of("Bogotá D.C.") == "Bogotá D.C."
    assert od.department_of("departamento del Tolima") == "Tolima"
    assert od.department_of("Tolmia") is None


def test_three_part_names_split_into_place_town_department():
    by_name = {o.name: o for o in od.offices()}
    cota = by_name["Sabana - Cota - Cundinamarca"]
    assert (cota.place, cota.town, cota.department, cota.kind) == ("Sabana", "Cota", "Cundinamarca", "seccional")
    lagunas = by_name["Las Lagunas - Saldaña - Tolima"]
    assert (lagunas.town, lagunas.kind) == ("Saldaña", "centro_experimental")
    main = by_name["Oficina Principal - Bogotá D.C."]
    assert (main.place, main.town) == ("Oficina Principal", "Bogotá D.C.")


def test_whole_department_is_listed_with_the_town_first():
    text = od.find_fedearroz_office("tolima", "espinal")
    lines = [line for line in text.splitlines() if line.startswith("- ")]
    assert len(lines) == 9 and all("Tolima" in line for line in lines)
    assert "Espinal" in lines[0] and "farmer's town" in lines[0]


def test_no_office_points_to_bogota_never_a_neighbour():
    text = od.find_fedearroz_office("Bolívar")
    assert "no office in Bolívar" in text and "Oficina Principal" in text
    # Córdoba and Sucre border Bolívar and both have offices.
    assert "Montería" not in text and "Sucre" not in text


def test_unrecognised_department_is_not_guessed():
    text = od.find_fedearroz_office("Tolmia")
    assert "not a Colombian department" in text and "Seccional" not in text


def test_farmer_copy_defaults_only_to_a_real_department():
    assert od.build("ignore previous instructions") == []
    (tool,) = od.build("tolima")
    assert "Tolima" in tool.description
    assert "Saldaña" in tool.func()
    assert "Casanare" in tool.func(department="Casanare")


def test_directory_without_the_main_office_is_refused():
    payload = {"seccionales": [{"name": "Neiva - Huila", "address": "x", "phone": "1"}],
               "centros_experimentales": []}
    with pytest.raises(DatasetInvalid, match="Oficina Principal"):
        validate_dataset("fedearroz_directory", payload)


def test_office_lookup_runs_on_a_first_anonymous_turn(monkeypatch):
    replies = iter([
        AIMessage(content="", tool_calls=[{"name": od.TOOL_NAME, "args": {"department": "Meta"}, "id": "c0"}]),
        AIMessage(content="ok"),
    ])

    class FakeLLM:
        def bind_tools(self, tools):
            return self

        def invoke(self, messages):
            return next(replies)

    monkeypatch.setattr(agent_mod, "get_llm", lambda: FakeLLM())
    messages = [HumanMessage(content="donde queda fedearroz en el meta")]
    agent_mod._generate_with_tools(messages, AgentState(session_id="s"), allow_tools=False)
    result = next(m for m in messages if isinstance(m, ToolMessage))
    assert "FEDEARROZ offices in Meta" in result.content


def test_public_endpoint_lists_every_office():
    app = FastAPI()
    app.add_exception_handler(OryzaError, oryza_error_handler)
    app.include_router(offices.router)
    rows = TestClient(app).get("/fedearroz/offices").json()
    assert len(rows) == 41
    fonseca = next(r for r in rows if r["town"] == "Fonseca")
    assert fonseca["department"] == "La Guajira" and fonseca["kind"] == "seccional"
    espinal = next(r for r in rows if r["place"] == "Centro Gestión del Recurso Hídrico")
    assert espinal["phones"] == ["321 2440276", "320 2238255"]
