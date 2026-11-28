from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.db import content_store
from app.core.config import REPO_ROOT, get_settings
from app.db.indexes import INDEXES
from app.core.exceptions import OryzaError
from app.core.security import FARMER_AUDIENCE, create_token, hash_password
from app.main import app as main_app
from app.main import oryza_error_handler
from app.routers import admin as admin_routes
from app.routers import deps
from app.services.content_validation import DatasetInvalid, validate_dataset
from app.tools import fedearroz_tools, products_tool
from tests.fake_mongo import FakeDb

SECRET = "s" * 48
PASSWORD = "correct horse battery"


def _file(name: str) -> dict:
    with (REPO_ROOT / "RAG" / f"{name}.json").open(encoding="utf-8") as fh:
        return json.load(fh)


@pytest.fixture(autouse=True)
def _clean_store():
    content_store.reset()
    yield
    content_store.reset()


@pytest.fixture
def db(monkeypatch):
    monkeypatch.setenv("ADMIN_JWT_SECRET", SECRET)
    get_settings.cache_clear()
    fake = FakeDb()
    fake.sync.admin_users.insert_one({
        "username": "beau", "password_hash": hash_password(PASSWORD),
        "created_at": datetime.now(timezone.utc),
    })
    yield fake
    get_settings.cache_clear()


@pytest.fixture
def client(db):
    app = FastAPI()
    app.add_exception_handler(OryzaError, oryza_error_handler)
    app.include_router(admin_routes.router)
    app.dependency_overrides[deps.mongo_db] = lambda: db
    return TestClient(app)


def _auth(client) -> dict:
    res = client.post("/admin/login", json={"username": "beau", "password": PASSWORD})
    assert res.status_code == 200 and "password" not in res.text.lower()
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


@pytest.mark.parametrize("dataset_id", content_store.DATASET_IDS)
def test_committed_datasets_pass_their_validator(dataset_id):
    validate_dataset(dataset_id, _file(dataset_id))


def test_validators_reject_the_known_traps():
    no_conditions = _file("fedearroz_prices")
    no_conditions["note"] = no_conditions["note"].split("CONDICIONES DE USO")[0]
    stale = _file("fedearroz_prices")
    stale["latest_year"], stale["latest_month"] = 2024, 9
    usd = _file("fedearroz_prices")
    usd["unit"] = "USD/tonne"
    world = _file("rice_producer_prices")
    world["countries"][0]["area_code"] = "5000"
    for dataset_id, payload in (("fedearroz_prices", no_conditions), ("fedearroz_prices", stale),
                                ("fedearroz_prices", usd), ("rice_producer_prices", world)):
        with pytest.raises(DatasetInvalid):
            validate_dataset(dataset_id, payload)


def test_store_wins_over_the_file_and_files_are_the_fallback():
    assert fedearroz_tools._load(fedearroz_tools.PRICES_PATH)["latest_year"] == 2026
    edited = _file("fedearroz_prices")
    edited["series"]["2026"]["8"] = edited["latest_price"] = 1_500_000.0
    content_store.put_dataset("fedearroz_prices", edited, 2)
    assert "1.500.000" in fedearroz_tools.get_colombia_rice_price()


def test_admin_routes_not_mounted_without_mongo():
    assert not any(p.startswith("/admin") for p in main_app.openapi()["paths"])


def test_farmer_token_rejected_by_admin_routes(client, db):
    # Same secret on purpose: the audience alone must stop it.
    admin_id = str(db.sync.admin_users.find_one()["_id"])
    token, _ = create_token(admin_id, FARMER_AUDIENCE, SECRET, 15)
    assert client.get("/admin/datasets", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_stale_dataset_version_is_409_and_changes_nothing(client, db):
    auth = _auth(client)
    body = {"payload": _file("fedearroz_area"), "sourceNote": "a"}
    client.put("/admin/datasets/fedearroz_area", headers=auth, json=body)
    client.put("/admin/datasets/fedearroz_area", headers=auth, json={**body, "sourceNote": "b", "version": 1})
    res = client.put("/admin/datasets/fedearroz_area", headers=auth, json={**body, "sourceNote": "c", "version": 1})
    assert res.status_code == 409
    assert db.sync.datasets.find_one()["source_note"] == "b"


def test_product_write_has_no_price_and_reaches_the_tool(client, db):
    auth = _auth(client)
    product = {"source": "invesa", "name": "Test 250 SC", "activeIngredient": "azoxystrobin"}
    assert client.put("/admin/products/invesa:t", headers=auth, json={**product, "priceMin": 1}).status_code == 422
    assert client.put("/admin/products/invesa:t", headers=auth, json=product).status_code == 200
    assert [h["id"] for h in products_tool.search_agrochemical_products("azoxystrobin")] == ["invesa:t"]


def test_chat_ttl_indexes_are_180_days():
    for name in ("conversations", "messages"):
        ttl = [m.document["expireAfterSeconds"] for m in INDEXES[name] if "expireAfterSeconds" in m.document]
        assert ttl == [15552000]
