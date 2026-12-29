"""Advanced AI Engineering modules: Calibration, Selective Classification, Drift & Dawid-Skene EM."""

from __future__ import annotations

from collections import Counter
import math
from typing import Any


def compute_confidence_calibration(
    predictions: list[dict[str, Any]],
    *,
    num_bins: int = 5,
) -> dict[str, Any]:
    """Compute Expected Calibration Error (ECE), Brier Score, and reliability buckets.

    Each entry in ``predictions`` expects:
      - ``confidence``: float in [0, 1] (or [0, 100], auto-normalized)
      - ``correct``: bool (whether predicted label matched ground truth)
    """
    if not predictions:
        return {
            "sample_count": 0,
            "ece": 0.0,
            "brier_score": 0.0,
            "mean_confidence": 0.0,
            "accuracy": 0.0,
            "calibration_status": "insufficient_data",
            "bins": [],
        }

    num_bins = max(2, min(num_bins, 20))
    normalized: list[tuple[float, float]] = []
    for row in predictions:
        raw_conf = float(row.get("confidence", 0.0))
        conf = raw_conf / 100.0 if raw_conf > 1.0 else raw_conf
        conf = max(0.0, min(1.0, conf))
        outcome = 1.0 if bool(row.get("correct", False)) else 0.0
        normalized.append((conf, outcome))

    n = len(normalized)
    brier_score = sum((c - y) ** 2 for c, y in normalized) / n
    mean_conf = sum(c for c, _ in normalized) / n
    accuracy = sum(y for _, y in normalized) / n

    ece = 0.0
    bins: list[dict[str, Any]] = []
    for idx in range(num_bins):
        low = idx / num_bins
        high = (idx + 1) / num_bins
        if idx == num_bins - 1:
            bucket = [(c, y) for c, y in normalized if low <= c <= high]
        else:
            bucket = [(c, y) for c, y in normalized if low <= c < high]

        if not bucket:
            bins.append(
                {
                    "range": f"{round(low * 100)}–{round(high * 100)}%",
                    "count": 0,
                    "avg_confidence": None,
                    "avg_accuracy": None,
                    "gap": None,
                }
            )
            continue

        avg_c = sum(c for c, _ in bucket) / len(bucket)
        avg_y = sum(y for _, y in bucket) / len(bucket)
        gap = abs(avg_c - avg_y)
        ece += (len(bucket) / n) * gap
        bins.append(
            {
                "range": f"{round(low * 100)}–{round(high * 100)}%",
                "count": len(bucket),
                "avg_confidence": round(avg_c, 4),
                "avg_accuracy": round(avg_y, 4),
                "gap": round(gap, 4),
            }
        )

    if ece <= 0.05:
        status = "well_calibrated"
    elif ece <= 0.12:
        status = "moderately_calibrated"
    else:
        status = "overconfident_or_miscalibrated"

    return {
        "sample_count": n,
        "ece": round(ece, 4),
        "brier_score": round(brier_score, 4),
        "mean_confidence": round(mean_conf, 4),
        "accuracy": round(accuracy, 4),
        "calibration_status": status,
        "bins": bins,
    }
