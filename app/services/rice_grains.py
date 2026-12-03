from __future__ import annotations

import logging

import cv2
import numpy as np

from app.core.config import GRAIN_CLASS_NAMES, get_settings
from app.core.load_grains_model import get_grains_model
from app.schemas.grains import GrainClassCount, GrainResult
from app.utils.image_utils import decode_image, to_data_uri
from app.utils.nms import batched_nms
from app.utils.postprocessing import xywh_to_xyxy
from app.utils.preprocessing import scale_boxes, to_tensor
"""Rice grain quality counts. Its classes are not diseases and never reach Weaviate."""

logger = logging.getLogger(__name__)

MAX_IMAGES = 1
GRAIN_LABELS = ("High quality", "Medium quality", "Broken")
# Ultralytics' default palette, first three entries, BGR.
COLORS = ((255, 42, 4), (235, 219, 11), (243, 243, 243))
ANNOTATED_MAX_WIDTH = 1280


def detect(image_bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """xyxy boxes in original pixels, scores, class ids; best score first.

    Letterbox, not crop or stretch: grain size is what separates broken from
    whole, so any distortion moves grains between classes.
    """
    s = get_settings()
    tensor, info = to_tensor(image_bgr, s.grains_input_size)
    preds = get_grains_model().run(tensor)[0].T  # (8400, 7)

    class_scores = preds[:, 4:]
    class_ids = class_scores.argmax(axis=1)
    scores = class_scores.max(axis=1)
    keep = scores > s.grains_confidence_threshold

    boxes = xywh_to_xyxy(preds[keep, :4])
    scores, class_ids = scores[keep], class_ids[keep]
    kept = batched_nms(boxes, scores, class_ids, s.grains_iou_threshold)
    idx = np.array(kept[: s.grains_max_detections], dtype=np.int64)

    # Return boxes in original image pixels, not the letterboxed tensor's. The model
    # is trained on 640x640, so the boxes are scaled to that size.
    return scale_boxes(boxes[idx], info), scores[idx], class_ids[idx]


def draw(image_bgr: np.ndarray, 
         boxes: np.ndarray, 
         cores: np.ndarray, 
         class_ids: np.ndarray
         ) -> np.ndarray:
    """Boxes and 'class conf' labels, sized the way ultralytics sizes them."""
    out = image_bgr.copy()
    h, w = out.shape[:2]
    lw = max(round((h + w) / 2 * 0.003), 2)
    tf = max(lw - 1, 1)
    fs = lw / 3

    for (x1, y1, x2, y2), score, cid in zip(boxes.astype(int), scores, class_ids):
        color = COLORS[int(cid)]
        cv2.rectangle(out, (x1, y1), (x2, y2), color, lw, cv2.LINE_AA)
        text = f"{GRAIN_CLASS_NAMES[int(cid)]} {score:.2f}"
        tw, th = cv2.getTextSize(text, 0, fs, tf)[0]
        above = y1 - th - 3 >= 0
        y_top = y1 - th - 3 if above else y1
        cv2.rectangle(out, (x1, y_top), (x1 + tw, y_top + th + 3), color, -1, cv2.LINE_AA)
        txt_color = (0, 0, 0) if sum(color) > 400 else (255, 255, 255)
        cv2.putText(out, text, (x1, y_top + th + 1), 0, fs, txt_color, tf, cv2.LINE_AA)

    return out


def analyze_grains(data: bytes, 
                   filename: str | None = None
                   ) -> GrainResult:
    s = get_settings()
    image = decode_image(data, filename)
    boxes, scores, class_ids = detect(image)

    counts = np.bincount(class_ids, minlength=len(GRAIN_CLASS_NAMES))
    total = int(counts.sum())
    saturated = total >= s.grains_max_detections
    logger.info("grains: %d detected %s%s", 
                total, counts.tolist(), 
                " (saturated)" if saturated else "")

    h, w = image.shape[:2]
    return GrainResult(
        total_grains=total,
        classes=[
            GrainClassCount(
                name=name,
                label=GRAIN_LABELS[i],
                count=int(counts[i]),
                percentage=round(100 * counts[i] / total, 1) if total else 0.0,
            )
            for i, name in enumerate(GRAIN_CLASS_NAMES)
        ],
        saturated=saturated,
        max_detections=s.grains_max_detections,
        confidence_threshold=s.grains_confidence_threshold,
        annotated_image=to_data_uri(draw(image, boxes, scores, class_ids),
                                    ANNOTATED_MAX_WIDTH),
        image_width=w,
        image_height=h,
        filename=filename,
    )
