from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import CLASS_NAMES, GRAIN_CLASS_NAMES, get_settings
from app.main import app
from app.services import rice_grains

GRAINS_DIR = Path(__file__).resolve().parents[1] / "test_imgs" / "grains"


class FakeModel:
    """Anchors given as (cx, cy, w, h, class_id, score) in 640 input pixels."""

    def __init__(self, anchors):
        self.out = np.zeros((1, 7, 8400), dtype=np.float32)
        for i, (cx, cy, w, h, cid, score) in enumerate(anchors):
            self.out[0, :4, i] = (cx, cy, w, h)
            self.out[0, 4 + cid, i] = score

    def run(self, tensor):
        return self.out


def _black_jpeg(size=640) -> bytes:
    return cv2.imencode(".jpg", np.zeros((size, size, 3), np.uint8))[1].tobytes()


def _grains(n_per_class):
    anchors, k = [], 0
    for cid, n in enumerate(n_per_class):
        for _ in range(n):
            anchors.append((20 + (k % 20) * 30, 20 + (k // 20) * 30, 10, 20, cid, 0.9))
            k += 1
    return anchors


def test_grain_classes_are_never_disease_classes():
    assert set(GRAIN_CLASS_NAMES).isdisjoint(CLASS_NAMES)


def test_counts_and_shares(monkeypatch):
    monkeypatch.setattr(rice_grains, "get_grains_model", lambda: FakeModel(_grains([6, 3, 1])))
    r = rice_grains.analyze_grains(_black_jpeg())
    assert r.total_grains == 10
    assert [c.count for c in r.classes] == [6, 3, 1]
    assert [c.percentage for c in r.classes] == [60.0, 30.0, 10.0]
    assert r.saturated is False
    assert r.annotated_image.startswith("data:image/jpeg;base64,")
    assert "not a mill grade" in r.notice


def test_hitting_max_detections_is_flagged_saturated(monkeypatch):
    monkeypatch.setattr(get_settings(), "grains_max_detections", 5)
    monkeypatch.setattr(rice_grains, "get_grains_model", lambda: FakeModel(_grains([6, 3, 1])))
    r = rice_grains.analyze_grains(_black_jpeg())
    assert r.total_grains == 5
    assert r.saturated is True


def test_empty_photo_reports_zero_without_dividing(monkeypatch):
    monkeypatch.setattr(rice_grains, "get_grains_model", lambda: FakeModel([]))
    r = rice_grains.analyze_grains(_black_jpeg())
    assert r.total_grains == 0
    assert all(c.percentage == 0.0 for c in r.classes)


def test_endpoint_needs_an_image():
    with TestClient(app) as c:
        res = c.post("/grains", data={"x": "y"})
    assert res.status_code == 400
    assert res.json()["code"] == "invalid_image"


# Square photos only: this ONNX takes 640x640, and these three are the ones
# whose Colab counts come from that same input (ultralytics predict, conf 0.25).
COLAB_COUNTS = {
    "cropped_image.png": [28, 91, 48],
    "gdhftftjgjgyk.jpeg": [1, 71, 56],
    "zvdbdfngyuk.jpg": [197, 55, 48],
}


@pytest.mark.slow
@pytest.mark.parametrize("name,expected", COLAB_COUNTS.items())
def test_backend_matches_ultralytics_on_square_photos(name, expected):
    path = GRAINS_DIR / name
    if not get_settings().grains_model_path.exists() or not path.exists():
        pytest.skip("grains model or test photo not present")
    r = rice_grains.analyze_grains(path.read_bytes(), name)
    assert [c.count for c in r.classes] == expected
