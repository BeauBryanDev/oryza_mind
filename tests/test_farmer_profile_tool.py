from __future__ import annotations

import asyncio

from bson import ObjectId

from app.schemas.chat import ChatRequest
from app.services import chat_service
from app.services.farm_context import FarmContext, FarmerProfile, farmer_profile
from app.tools import farmer_profile_tool as fp
from tests.fake_mongo import FakeDb
from tests.test_farm_economy_toolset import _cycle


def test_profile_takes_no_arguments_and_quotes_the_farmers_text():
    farm = FarmContext(cycle_id=ObjectId(), block="", cycle=_cycle(), farm_name="La Esperanza", lot_name="L1")
    (tool,) = fp.build(FarmerProfile("Ana", "Rojas", "Espinal", "Tolima"), farm)
    assert tool.name == fp.TOOL_NAME and tool.args == {}
    text = tool.func()
    assert 'First name: "Ana"' in text and 'Location: "Espinal", "Tolima"' in text
    assert 'farm "La Esperanza", lot "L1", 2026-I' in text and 'variety "Fedearroz 67"' in text


def test_no_cycle_and_no_place_say_so():
    text = fp.render(FarmerProfile("Ana", "Rojas"), None)
    assert "Location: not recorded" in text and "none linked" in text


def test_profile_reads_only_name_and_place():
    db = FakeDb(with_indexes=False)
    fid = ObjectId()
    db.sync.farmers.insert_one({"_id": fid, "first_name": "Ana", "last_name": "Rojas", "department": "Tolima",
                                "phone_e164": "+573102270599", "email": "ana@example.com",
                                "address": "Vereda X", "password_hash": "h"})
    profile = asyncio.run(farmer_profile(db, fid))
    assert profile == FarmerProfile("Ana", "Rojas", None, "Tolima")


def test_only_a_logged_in_farmer_gets_the_tool(monkeypatch):
    seen: list[list[str]] = []

    def fake_run_agent(message, state, history):
        seen.append([t.name for t in state.extra_tools])
        return "ok", []

    monkeypatch.setattr(chat_service, "run_agent", fake_run_agent)
    request = ChatRequest(message="hola")
    chat_service.run_chat(request, "s", [], None, FarmerProfile("Ana", "Rojas", None, "Meta"))
    chat_service.run_chat(request, "s", [])
    assert fp.TOOL_NAME in seen[0] and "find_fedearroz_office" in seen[0]
    assert seen[1] == []
