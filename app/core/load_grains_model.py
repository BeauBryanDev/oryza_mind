from __future__ import annotations

import ast
import logging
from functools import lru_cache

import numpy as np
import onnxruntime as ort

from app.core.config import GRAIN_CLASS_NAMES, get_settings
from app.core.exceptions import InferenceError, ModelNotLoadedError
"""ONNX Runtime wrapper for the rice grain quality detector."""

logger = logging.getLogger(__name__)

EXPECTED_INPUT = (1, 3, 640, 640)
EXPECTED_OUTPUT = (1, 4 + len(GRAIN_CLASS_NAMES), 8400)


class GrainsModel:
    def __init__(self, session: ort.InferenceSession):
        self.session = session
        self.input_name = session.get_inputs()[0].name

    def run(self, tensor: np.ndarray) -> np.ndarray:
        """Raw output0, (1, 7, 8400): 4 box + 3 class scores per anchor."""
        try:
            return self.session.run(None, {self.input_name: tensor})[0]
        
        except Exception as exc:
            logger.exception("grains onnx inference failed")
            raise InferenceError(str(exc)) from exc


@lru_cache
def get_grains_model() -> GrainsModel:
    path = get_settings().grains_model_path
    if not path.exists():
        raise ModelNotLoadedError(f"Grains model file not found at {path}")

    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])

    shape = tuple(session.get_inputs()[0].shape)
    if shape != EXPECTED_INPUT:
        raise ModelNotLoadedError(f"Grains model input shape {shape}, want {EXPECTED_INPUT}")
    
    out_shape = tuple(session.get_outputs()[0].shape)
    if out_shape != EXPECTED_OUTPUT:
        raise ModelNotLoadedError(f"Grains model output shape {out_shape}, want {EXPECTED_OUTPUT}")

    # A retrain that reorders classes would silently swap the counts.
    names = session.get_modelmeta().custom_metadata_map.get("names")
    if names is not None:
        found = tuple(ast.literal_eval(names)[i] for i in range(len(GRAIN_CLASS_NAMES)))
        if found != GRAIN_CLASS_NAMES:
            raise ModelNotLoadedError(f"Grains model classes {found}, want {GRAIN_CLASS_NAMES}")

    logger.info("grains model loaded from %s", path)
    return GrainsModel(session)


def is_grains_model_available() -> bool:
    try:
        get_grains_model()
        return True
    except Exception:
        return False
