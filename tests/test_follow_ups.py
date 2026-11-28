from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.exceptions import OryzaError
from app.main import oryza_error_handler
from app.routers import analysis, auth, cycles, deps, diagnoses, follow_ups, plots
from tests.test_diagnosis_log import FILES, _signup, db  # noqa: F401  (fixture)


@pytest.fixture
def client(db):  # noqa: F811
    app = FastAPI()
    app.add_exception_handler(OryzaError, oryza_error_handler)
    for module in (analysis, auth, plots, cycles, diagnoses, follow_ups):
        app.include_router(module.router)
    app.dependency_overrides[deps.mongo_db] = lambda: db
    return TestClient(app)


def _setup(client):
    auth_ = _signup(client, "3102270599")
    plot = client.post("/plots", headers=auth_, json={"farmName": "F", "lotName": "L", "areaHectares": 1}).json()
    cycle = client.post("/cycles", headers=auth_, json={"plotId": plot["id"], "year": 2026,
                                                        "semester": "II", "system": "riego"}).json()
    return auth_, cycle


def _photo(client, auth_, cycle) -> str:
    return client.post("/analyze", headers=auth_, files=FILES, data={"cycleId": cycle["id"]}).headers["x-diagnosis-id"]


def _pending(client, auth_):
    return client.get("/follow-ups", headers=auth_).json()


def test_repeat_detection_opens_one_follow_up_and_a_dispute_dismisses_it(client):
    auth_, cycle = _setup(client)
    first = _photo(client, auth_, cycle)
    _photo(client, auth_, cycle)
    (pending,) = _pending(client, auth_)
    assert pending["disease"] == "Brown_Spot" and pending["reason"] == "recheck_after_detection"
    assert pending["isDue"] is False

    client.patch(f"/diagnoses/{first}", headers=auth_, json={"farmerVerdict": "disputed"})
    assert _pending(client, auth_) == []
    # Confirming the same reading later does not resurrect a dismissed reminder.
    client.patch(f"/diagnoses/{first}", headers=auth_, json={"farmerVerdict": "confirmed"})
    assert _pending(client, auth_) == []


def test_a_photo_after_due_closes_the_recheck(client, db):  # noqa: F811
    auth_, cycle = _setup(client)
    _photo(client, auth_, cycle)
    db.sync.follow_ups.update_many({}, {"$set": {"due_at": datetime.now(timezone.utc) - timedelta(days=1)}})
    assert _pending(client, auth_)[0]["isDue"] is True

    closer = _photo(client, auth_, cycle)
    done = client.get("/follow-ups?status=done", headers=auth_).json()
    assert len(done) == 1 and done[0]["resolvedBy"] == closer
    # Brown spot is still there, so the new photo opens the next re-check.
    assert [f["disease"] for f in _pending(client, auth_)] == ["Brown_Spot"]


def test_fungicide_supersedes_the_detection_recheck_once(client):
    auth_, cycle = _setup(client)
    _photo(client, auth_, cycle)
    applications = [
        {"applicationNumber": 1, "date": "2026-10-12", "category": "fungicida", "target": "mancha parda",
         "products": [{"concept": "Producto X", "dose": 1.0, "unitValueCop": 50_000}]},
        {"applicationNumber": 2, "category": "herbicida", "target": "Brown_Spot"},
    ]
    res = client.put(f"/cycles/{cycle['id']}/phytosanitary", headers=auth_,
                     json={"version": 1, "data": applications})
    assert res.status_code == 200, res.text
    (pending,) = _pending(client, auth_)
    assert pending["reason"] == "recheck_after_treatment"
    assert pending["dueAt"].startswith("2026-10-26")

    client.post(f"/follow-ups/{pending['id']}/dismiss", headers=auth_)
    client.put(f"/cycles/{cycle['id']}/phytosanitary", headers=auth_,
               json={"version": res.json()["version"], "data": applications})
    assert _pending(client, auth_) == []
