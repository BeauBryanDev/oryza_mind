from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.exceptions import OryzaError
from app.db.repositories.farmers import FARMER_OWNED_COLLECTIONS
from app.main import oryza_error_handler
from app.routers import auth, cycles, deps, plots
from tests.fake_mongo import FakeDb

POLICY = "2026-11-v1"


@pytest.fixture
def db(monkeypatch):
    monkeypatch.setenv("FARMER_JWT_SECRET", "f" * 48)
    monkeypatch.setenv("CONSENT_POLICY_VERSION", POLICY)
    get_settings.cache_clear()
    yield FakeDb()
    get_settings.cache_clear()


@pytest.fixture
def client(db):
    app = FastAPI()
    app.add_exception_handler(OryzaError, oryza_error_handler)
    for module in (auth, plots, cycles):
        app.include_router(module.router)
    app.dependency_overrides[deps.mongo_db] = lambda: db
    return TestClient(app)


def _signup(client, phone: str) -> dict:
    res = client.post("/auth/signup", json={
        "phone": phone, "password": "arroz-2026", "firstName": "Ana", "lastName": "Rojas",
        "consent": {"accepted": True, "policyVersion": POLICY},
    })
    assert res.status_code == 201, res.text
    assert "password" not in res.text.lower()
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


def _cycle(client, auth: dict, area: float = 2.5) -> dict:
    plot = client.post("/plots", headers=auth, json={"farmName": "La Esperanza", "lotName": "L1",
                                                     "areaHectares": area}).json()
    res = client.post("/cycles", headers=auth, json={"plotId": plot["id"], "year": 2026,
                                                     "semester": "I", "system": "riego"})
    assert res.status_code == 201, res.text
    return res.json()


def _put(client, auth, cycle, section, data, version=None):
    return client.put(f"/cycles/{cycle['id']}/{section}", headers=auth,
                      json={"version": version or cycle["version"], "data": data})


def test_three_spellings_are_one_account(client):
    _signup(client, "310 2270599")
    for phone in ("3102270599", "+57 310 227 0599"):
        res = client.post("/auth/login", json={"phone": phone, "password": "arroz-2026"})
        assert res.status_code == 200
    assert client.post("/auth/signup", json={
        "phone": "+573102270599", "password": "arroz-2026", "firstName": "x", "lastName": "y",
        "consent": {"accepted": True, "policyVersion": POLICY},
    }).status_code == 409


def test_totals_follow_page_22(client):
    auth = _signup(client, "3102270599")
    cycle = _cycle(client, auth, area=2.5)
    # Rate: 2 passes x 150.000 per pass, on 2.5 ha.
    cycle = _put(client, auth, cycle, "soil_preparation", {"machinery": [
        {"concept": "rastreada", "passesPerHa": 2, "unitValueCop": 150_000, "totalPerLotCop": 1},
    ]}).json()
    machinery = cycle["soilPreparation"]["machinery"][0]
    assert machinery["totalPerHaCop"] == 300_000 and machinery["totalPerLotCop"] == 750_000

    # Harvest: per-lot quantity is entered, not derived from area.
    cycle = _put(client, auth, cycle, "harvest", {"activities": [
        {"concept": "cosecha", "unit": "bulto", "quantityPerHa": 100, "quantityPerLot": 240,
         "unitValueCop": 3_000},
    ]}).json()
    assert cycle["harvest"]["activities"][0]["totalPerLotCop"] == 720_000

    cycle = _put(client, auth, cycle, "other_expenses", [
        {"concept": "administracion", "amountPerLotCop": 530_000},
    ]).json()
    cycle = _put(client, auth, cycle, "sale", {"tonsPerLot": 0}).json()
    totals = cycle["totals"]
    assert totals["labourCostCop"] == 1_470_000
    assert totals["totalLotCostCop"] == 2_000_000
    assert totals["costPerHectareCop"] == 800_000
    assert totals["costPerTonCop"] is None  # zero tonnes, not a division by zero

    cycle = _put(client, auth, cycle, "sale", {"tonsPerLot": 16, "salePricePerTonCop": 100_000}).json()
    assert cycle["totals"]["costPerTonCop"] == 125_000
    assert cycle["totals"]["netProfitCop"] == -400_000  # a loss is a result
    assert cycle["status"] == "harvested"


def test_plot_area_edit_leaves_the_cycle_snapshot(client):
    auth = _signup(client, "3102270599")
    cycle = _cycle(client, auth, area=2.0)
    cycle = _put(client, auth, cycle, "other_expenses", [{"concept": "x", "amountPerLotCop": 1_000_000}]).json()
    client.patch(f"/plots/{cycle['plotId']}", headers=auth, json={"areaHectares": 4.0})
    again = client.get(f"/cycles/{cycle['id']}", headers=auth).json()
    assert again["info"]["areaHectares"] == 2.0
    assert again["totals"]["costPerHectareCop"] == 500_000


def test_cycle_list_carries_the_sowing_date(client):
    auth = _signup(client, "3102270599")
    cycle = _cycle(client, auth)
    assert client.get("/cycles", headers=auth).json()[0]["sowingDate"] is None
    _put(client, auth, cycle, "sowing", {"sowingDate": "2026-03-04"})
    row = client.get("/cycles", headers=auth).json()[0]
    assert row["sowingDate"] == "2026-03-04"
    assert "sowing" not in row and "fertilization" not in row


def test_stale_version_is_409_and_changes_nothing(client):
    auth = _signup(client, "3102270599")
    cycle = _cycle(client, auth)
    first = _put(client, auth, cycle, "sale", {"tonsPerLot": 10})
    assert first.status_code == 200
    stale = _put(client, auth, cycle, "sale", {"tonsPerLot": 99}, version=cycle["version"])
    assert stale.status_code == 409
    assert client.get(f"/cycles/{cycle['id']}", headers=auth).json()["sale"]["tonsPerLot"] == 10


def test_another_farmers_records_are_404(client):
    ana = _signup(client, "3102270599")
    cycle = _cycle(client, ana)
    collaborator = client.post("/collaborators", headers=ana, json={"name": "Pedro"}).json()

    luis = _signup(client, "3209998877")
    assert client.get(f"/cycles/{cycle['id']}", headers=luis).status_code == 404
    assert client.get(f"/plots/{cycle['plotId']}", headers=luis).status_code == 404
    assert client.delete(f"/collaborators/{collaborator['id']}", headers=luis).status_code == 404
    assert _put(client, luis, cycle, "sale", {"tonsPerLot": 1}).status_code == 404
    # Nor can Luis open a cycle on Ana's plot.
    assert client.post("/cycles", headers=luis, json={"plotId": cycle["plotId"], "year": 2026,
                                                      "semester": "II", "system": "riego"}).status_code == 404


def test_delete_account_cascades(client, db):
    auth = _signup(client, "3102270599")
    _cycle(client, auth)
    client.post("/collaborators", headers=auth, json={"name": "Pedro"})
    assert client.delete("/me", headers=auth).status_code == 204
    for name in (*FARMER_OWNED_COLLECTIONS, "farmers"):
        assert db.sync[name].count_documents({}) == 0, name
    assert client.get("/me", headers=auth).status_code == 401
