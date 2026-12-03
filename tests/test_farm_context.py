from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from bson import ObjectId

from app.agent.state import AgentState
from app.models.cycle import ProductiveCycle
from app.models.diagnosis import Diagnosis
from app.services.farm_context import filter_from, render
from tests.test_chat_memory import client, seen  # noqa: F401  (fixtures)
from tests.test_diagnosis_log import FILES, _signup, db  # noqa: F401  (fixture)

NOW = datetime(2026, 11, 25, tzinfo=timezone.utc)


def _diagnosis(days_ago: int, findings, verdict="unreviewed") -> Diagnosis:
    return Diagnosis(
        id=str(ObjectId()), farmer_id=str(ObjectId()), cycle_id=str(ObjectId()), kind="leaf",
        taken_at=NOW - timedelta(days=days_ago), image_count=1, model="m", farmer_verdict=verdict,
        leaf={"findings": [{"name": n, "confidence": 0.8, "lesion_count": 1, "affected_ratio": r,
                            "severity": "MODERATE"} for n, r in findings],
              "image_ratios": [0.06], "max_image_ratio": 0.06, "severity": "MODERATE"},
    )


def test_no_dose_or_rate_reaches_the_block():
    cycle = ProductiveCycle(
        id=str(ObjectId()), farmer_id=str(ObjectId()), plot_id=str(ObjectId()),
        info={"year": 2026, "semester": "II", "system": "riego", "areaHectares": 2},
        sowing={"sowingDate": "2026-09-01", "variety": "Fedearroz 67"},
        phytosanitary=[{"applicationNumber": 1, "date": "2026-10-12", "category": "fungicida",
                        "target": "mancha parda, aplicar 1,5 kg por hectárea",
                        "products": [{"concept": "Amistar Top 325 SC 0.5 L/ha", "dose": 0.5,
                                      "unit": "l_ha", "unitValueCop": 98_000}]}],
    )
    block = render(cycle, {"farm_name": "La Esperanza", "lot_name": "L1"},
                   [_diagnosis(9, [("Brown_Spot", 0.061)]), _diagnosis(0, [("Brown_Spot", 0.03)])], [], NOW)
    assert "Amistar Top 325 SC" in block and "85 days after sowing" in block
    assert "Brown_Spot 6.1 % -> 3.0 % over 9 days, 2 checks, indicative" in block
    for leak in ("0.5", "1,5", "L/ha", "kg", "hect", "l_ha", "98"):
        assert leak not in block, leak
    assert not re.search(r"\d\s*(?:l|kg|cc|ml)\b", block, re.IGNORECASE)


def test_a_disputed_diagnosis_never_becomes_the_filter():
    assert filter_from([_diagnosis(1, [("Leaf_Blast", 0.05)], verdict="disputed")], NOW) == []
    # The newest undisputed one wins, at most two classes, and only within 14 days.
    recent = [_diagnosis(1, [("Leaf_Blast", 0.05)], "disputed"),
              _diagnosis(3, [("Sheath_Blight", 0.1), ("Brown_Spot", 0.02)]),
              _diagnosis(5, [("Narrow_Brown", 0.1)])]
    assert filter_from(recent, NOW) == ["Sheath_Blight", "Brown_Spot"]
    assert filter_from([_diagnosis(20, [("Brown_Spot", 0.1)])], NOW) == []


def test_a_photo_this_turn_beats_the_remembered_filter():
    state = AgentState(session_id="s", disease_name="Leaf_Blast", diseases=["Leaf_Blast"],
                       history_diseases=["Brown_Spot"])
    assert state.target_diseases == ["Leaf_Blast"]
    assert AgentState(session_id="s", history_diseases=["Brown_Spot"]).target_diseases == ["Brown_Spot"]


def test_chat_on_the_single_active_cycle_gets_the_block(client, db, monkeypatch):  # noqa: F811
    from app.routers import chat as chat_routes, cycles, plots
    from app.services import diagnosis_log
    got = {}

    def capture(request, session_id, history, farm=None, profile=None):
        got["farm"] = farm
        from app.schemas.chat import ChatResponse
        return ChatResponse(reply="ok"), []

    monkeypatch.setattr(chat_routes, "run_chat", capture)
    monkeypatch.setattr(chat_routes, "get_db", lambda: db)
    for module in (plots, cycles):
        client.app.include_router(module.router)
    auth_ = _signup(client, "3102270599")
    plot = client.post("/plots", headers=auth_, json={"farmName": "F", "lotName": "L1", "areaHectares": 1}).json()
    cycle = client.post("/cycles", headers=auth_, json={"plotId": plot["id"], "year": 2026,
                                                        "semester": "II", "system": "riego"}).json()
    client.put(f"/cycles/{cycle['id']}/sowing", headers=auth_,
               json={"version": 1, "data": {"sowingDate": "2026-09-01", "variety": "F67"}})
    db.sync.diagnoses.insert_one({
        "farmer_id": ObjectId(cycle["farmerId"]), "cycle_id": ObjectId(cycle["id"]), "kind": "leaf",
        "taken_at": datetime.now(timezone.utc), "image_count": 1, "model": "m", "farmer_verdict": "confirmed",
        "leaf": {"findings": [{"name": "Brown_Spot", "confidence": 0.8, "lesion_count": 2,
                               "affected_ratio": 0.04, "severity": "MODERATE"}],
                 "image_ratios": [0.04], "max_image_ratio": 0.04, "severity": "MODERATE"},
    })
    res = client.post("/chat", headers=auth_, json={"message": "¿cómo sigue mi lote?"})
    farm = got["farm"]
    assert farm is not None and farm.filter_diseases == ["Brown_Spot"]
    assert '"L1"' in farm.block and "confirmed by the farmer" in farm.block
    conv = db.sync.conversations.find_one({"_id": ObjectId(res.headers["x-conversation-id"])})
    assert str(conv["cycle_id"]) == cycle["id"]
