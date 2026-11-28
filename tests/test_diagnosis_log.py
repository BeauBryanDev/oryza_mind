from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.exceptions import OryzaError
from app.main import oryza_error_handler
from app.routers import analysis, auth, cycles, deps, plots, spike
from app.schemas.analysis import AnalysisResult, DiseaseFinding, SegmentationResult
from app.schemas.common import SeverityLevel
from app.schemas.spike import SpikeLabel, SpikePrediction, SpikeResult
from app.services import diagnosis_log
from tests.fake_mongo import FakeDb

POLICY = "2026-11-v1"
OVERLAY = "data:image/jpeg;base64,/9j/AAAA"


def _leaf_result(images) -> AnalysisResult:
    finding = DiseaseFinding(name="Brown_Spot", confidence=0.8, lesion_count=3,
                             affected_ratio=0.12, severity=SeverityLevel.HIGH, image_indices=[0])
    return AnalysisResult(
        diseases=[finding], primary_disease=finding,
        overall_affected_ratio=0.12, overall_severity=SeverityLevel.HIGH,
        segmentations=[
            SegmentationResult(image_index=0, original_url="blob:x", overlay_url=OVERLAY, affected_ratio=0.12),
            SegmentationResult(image_index=1, original_url="blob:y", overlay_url=OVERLAY, affected_ratio=0.0),
        ],
        recommendations=["Apply the label rate"],
    )


def _spike_result(images) -> SpikeResult:
    return SpikeResult(
        predictions=[SpikePrediction(image_index=0, label=SpikeLabel.UNHEALTHY, confidence=0.55,
                                     unhealthy_score=0.55, uncertain=True)],
        overall_label=SpikeLabel.UNHEALTHY, unhealthy_count=1, total_count=1,
    )


@pytest.fixture
def db(monkeypatch):
    monkeypatch.setenv("MONGO_URI", "mongodb://fake")
    monkeypatch.setenv("FARMER_JWT_SECRET", "f" * 48)
    monkeypatch.setenv("CONSENT_POLICY_VERSION", POLICY)
    get_settings.cache_clear()
    fake = FakeDb()
    monkeypatch.setattr(diagnosis_log, "get_db", lambda: fake)
    monkeypatch.setattr(analysis, "analyze", _leaf_result)
    monkeypatch.setattr(spike, "classify", _spike_result)
    yield fake
    get_settings.cache_clear()


@pytest.fixture
def client(db):
    app = FastAPI()
    app.add_exception_handler(OryzaError, oryza_error_handler)
    for module in (analysis, spike, auth, plots, cycles):
        app.include_router(module.router)
    app.dependency_overrides[deps.mongo_db] = lambda: db
    return TestClient(app)


def _signup(client, phone: str) -> dict:
    res = client.post("/auth/signup", json={
        "phone": phone, "password": "arroz-2026", "firstName": "Ana", "lastName": "Rojas",
        "consent": {"accepted": True, "policyVersion": POLICY},
    })
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


FILES = {"image_0": ("a.jpg", b"x", "image/jpeg"), "image_1": ("b.jpg", b"y", "image/jpeg")}


def test_anonymous_run_is_unchanged_and_writes_nothing(client, db):
    res = client.post("/analyze", files=FILES)
    assert res.status_code == 200
    assert "x-diagnosis-id" not in res.headers
    assert res.json() == _leaf_result(None).model_dump(mode="json", by_alias=True)
    assert db.sync.diagnoses.count_documents({}) == 0


def test_logged_in_run_stores_numbers_only(client, db):
    auth = _signup(client, "3102270599")
    plot = client.post("/plots", headers=auth, json={"farmName": "F", "lotName": "L", "areaHectares": 1}).json()
    cycle = client.post("/cycles", headers=auth, json={"plotId": plot["id"], "year": 2026,
                                                       "semester": "II", "system": "riego"}).json()

    res = client.post("/analyze", headers=auth, files=FILES, data={"cycleId": cycle["id"]})
    assert res.status_code == 200
    doc = db.sync.diagnoses.find_one({"_id": __import__("bson").ObjectId(res.headers["x-diagnosis-id"])})
    assert str(doc["cycle_id"]) == cycle["id"] and str(doc["plot_id"]) == plot["id"]
    assert doc["leaf"]["image_ratios"] == [0.12, 0.0] and doc["leaf"]["max_image_ratio"] == 0.12
    assert doc["leaf"]["findings"][0]["name"] == "Brown_Spot"
    stored = repr(doc)
    for forbidden in ("data:", "base64", "blob:", "http", "Apply the label rate"):
        assert forbidden not in stored, forbidden

    res = client.post("/spike", headers=auth, files={"image_0": FILES["image_0"]})
    panicle = db.sync.diagnoses.find_one({"kind": "panicle"})["panicle"]
    assert panicle == {"overall_label": "UNHEALTHY", "unhealthy_scores": [0.55], "uncertain_count": 1}


def test_another_farmers_cycle_is_404_and_writes_nothing(client, db):
    ana = _signup(client, "3102270599")
    plot = client.post("/plots", headers=ana, json={"farmName": "F", "lotName": "L", "areaHectares": 1}).json()
    cycle = client.post("/cycles", headers=ana, json={"plotId": plot["id"], "year": 2026,
                                                      "semester": "II", "system": "riego"}).json()
    luis = _signup(client, "3209998877")
    res = client.post("/analyze", headers=luis, files=FILES, data={"cycleId": cycle["id"]})
    assert res.status_code == 404
    assert db.sync.diagnoses.count_documents({}) == 0


def test_mongo_failure_still_returns_the_result(client, db, monkeypatch):
    auth = _signup(client, "3102270599")

    class Down:
        def __getattr__(self, name):
            raise ConnectionError("atlas down")

    monkeypatch.setattr(diagnosis_log, "get_db", lambda: Down())
    res = client.post("/analyze", headers=auth, files=FILES)
    assert res.status_code == 200 and "x-diagnosis-id" not in res.headers
