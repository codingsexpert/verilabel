"""Split Conformal Prediction for distribution-free label-set coverage guarantees."""

from __future__ import annotations

import math
from typing import Any


def calibrate_conformal_quantile(
    calibration_probs: list[float],
    *,
    alpha: float = 0.10,
) -> float:
    """Compute finite-sample conformal quantile q_hat from true-class probabilities.

    Nonconformity score: s_i = 1 - p_i(y_true).
    Guarantees P(y_true in C(x)) >= 1 - alpha under exchangeability.
    """
    if not calibration_probs:
        return 1.0
    alpha = max(0.01, min(0.5, alpha))
    scores = sorted(1.0 - max(0.0, min(1.0, float(p))) for p in calibration_probs)
    n = len(scores)
    rank = math.ceil((n + 1) * (1.0 - alpha))
    idx = min(max(rank - 1, 0), n - 1)
    return round(scores[idx], 4)


def predict_conformal_set(
    label_probs: dict[str, float],
    q_hat: float,
) -> dict[str, Any]:
    """Return the conformal prediction set C(x) = {y : 1 - p(y) <= q_hat}."""
    if not label_probs:
        return {"prediction_set": [], "set_size": 0, "ambiguous": False}
    threshold = 1.0 - q_hat
    pred_set = sorted(
        lbl for lbl, prob in label_probs.items() if float(prob) >= threshold
    )
    if not pred_set:
        best_lbl = max(label_probs.items(), key=lambda x: x[1])[0]
        pred_set = [best_lbl]
    return {
        "prediction_set": pred_set,
        "set_size": len(pred_set),
        "ambiguous": len(pred_set) > 1,
        "prob_threshold": round(threshold, 4),
    }
