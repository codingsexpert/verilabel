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


def optimize_selective_threshold(
    predictions: list[dict[str, Any]],
    *,
    max_error_rate: float = 0.05,
) -> dict[str, Any]:
    """Compute a Risk-Coverage curve (Selective Classification) to optimize auto-label routing.

    Finds the confidence threshold that maximizes auto-labelled coverage while
    keeping selective error rate <= ``max_error_rate``.
    """
    if not predictions:
        return {
            "sample_count": 0,
            "target_max_error_rate": max_error_rate,
            "recommended_threshold": None,
            "recommended_coverage": 0.0,
            "recommended_error_rate": 0.0,
            "curve": [],
        }

    normalized: list[tuple[float, bool]] = []
    for row in predictions:
        raw_conf = float(row.get("confidence", 0.0))
        conf = raw_conf / 100.0 if raw_conf > 1.0 else raw_conf
        conf = max(0.0, min(1.0, conf))
        normalized.append((conf, bool(row.get("correct", False))))

    n = len(normalized)
    thresholds = [round(t / 100.0, 2) for t in range(50, 100, 5)]
    curve: list[dict[str, Any]] = []
    best: dict[str, Any] | None = None

    for tau in thresholds:
        accepted = [(c, ok) for c, ok in normalized if c >= tau]
        if not accepted:
            curve.append(
                {
                    "threshold": tau,
                    "coverage": 0.0,
                    "error_rate": 0.0,
                    "accepted_count": 0,
                }
            )
            continue

        errors = sum(1 for _, ok in accepted if not ok)
        coverage = len(accepted) / n
        error_rate = errors / len(accepted)
        point = {
            "threshold": tau,
            "coverage": round(coverage, 4),
            "error_rate": round(error_rate, 4),
            "accepted_count": len(accepted),
        }
        curve.append(point)
        if error_rate <= max_error_rate:
            if best is None or point["coverage"] >= best["coverage"]:
                best = point

    return {
        "sample_count": n,
        "target_max_error_rate": round(max_error_rate, 4),
        "recommended_threshold": best["threshold"] if best else None,
        "recommended_coverage": best["coverage"] if best else 0.0,
        "recommended_error_rate": best["error_rate"] if best else 0.0,
        "curve": curve,
    }


def detect_label_drift(
    baseline_labels: list[str],
    current_labels: list[str],
    *,
    epsilon: float = 1e-6,
) -> dict[str, Any]:
    """Detect label distribution shift using Jensen-Shannon Divergence and PSI.

    PSI interpretation:
      - < 0.10: stable
      - 0.10 to 0.25: moderate_drift
      - >= 0.25: significant_drift
    """
    if not baseline_labels or not current_labels:
        return {
            "baseline_count": len(baseline_labels),
            "current_count": len(current_labels),
            "js_divergence": 0.0,
            "psi": 0.0,
            "drift_status": "insufficient_data",
            "per_label": [],
        }

    base_counts = Counter(baseline_labels)
    curr_counts = Counter(current_labels)
    labels = sorted(set(base_counts) | set(curr_counts))
    n_base = len(baseline_labels)
    n_curr = len(current_labels)

    def _kl(p: dict[str, float], q: dict[str, float]) -> float:
        return sum(
            p[lbl] * math.log2(p[lbl] / q[lbl])
            for lbl in labels
            if p[lbl] > 0.0 and q[lbl] > 0.0
        )

    p_raw = {lbl: base_counts.get(lbl, 0) / n_base for lbl in labels}
    q_raw = {lbl: curr_counts.get(lbl, 0) / n_curr for lbl in labels}
    p_smooth = {lbl: (p_raw[lbl] + epsilon) for lbl in labels}
    q_smooth = {lbl: (q_raw[lbl] + epsilon) for lbl in labels}
    p_sum = sum(p_smooth.values())
    q_sum = sum(q_smooth.values())
    p = {lbl: v / p_sum for lbl, v in p_smooth.items()}
    q = {lbl: v / q_sum for lbl, v in q_smooth.items()}
    m = {lbl: 0.5 * (p[lbl] + q[lbl]) for lbl in labels}

    js_div = max(0.0, min(1.0, 0.5 * _kl(p, m) + 0.5 * _kl(q, m)))
    psi = sum((q[lbl] - p[lbl]) * math.log(q[lbl] / p[lbl]) for lbl in labels)

    if psi >= 0.25:
        status = "significant_drift"
    elif psi >= 0.10:
        status = "moderate_drift"
    else:
        status = "stable"

    per_label = [
        {
            "label": lbl,
            "baseline_pct": round(p_raw[lbl] * 100.0, 2),
            "current_pct": round(q_raw[lbl] * 100.0, 2),
            "delta_pct": round((q_raw[lbl] - p_raw[lbl]) * 100.0, 2),
        }
        for lbl in labels
    ]

    return {
        "baseline_count": n_base,
        "current_count": n_curr,
        "js_divergence": round(js_div, 4),
        "psi": round(psi, 4),
        "drift_status": status,
        "per_label": per_label,
    }


def compute_label_entropy(votes: list[str]) -> float:
    """Return normalized Shannon entropy in [0.0, 1.0] for a list of rater labels.

    0.0 means unanimous agreement; 1.0 means uniform maximum disagreement.
    """
    if len(votes) <= 1:
        return 0.0
    counts = Counter(votes)
    if len(counts) <= 1:
        return 0.0
    total = len(votes)
    entropy = -sum(
        (c / total) * math.log2(c / total) for c in counts.values() if c > 0
    )
    max_entropy = math.log2(len(counts))
    return round(entropy / max_entropy, 4) if max_entropy > 0 else 0.0


def dawid_skene_em(
    observations: list[dict[str, str]],
    *,
    max_iter: int = 50,
    tol: float = 1e-6,
    smoothing: float = 1e-3,
) -> dict[str, Any]:
    """Run Dawid-Skene Expectation-Maximization (EM) truth inference across raters.

    Each entry in ``observations`` maps ``rater_name -> chosen_label`` for one item.
    Learns each rater's latent confusion matrix and diagonal reliability weight
    alongside posterior true-label probabilities per item.
    """
    if not observations:
        return {
            "item_count": 0,
            "raters": [],
            "labels": [],
            "iterations": 0,
            "class_priors": {},
            "rater_reliability": {},
            "confusion_matrices": {},
            "inferred_items": [],
        }

    raters = sorted({r for obs in observations for r in obs})
    labels = sorted({lbl for obs in observations for lbl in obs.values()})
    k = len(labels)
    n = len(observations)
    if k == 0 or not raters:
        return {
            "item_count": n,
            "raters": raters,
            "labels": labels,
            "iterations": 0,
            "class_priors": {},
            "rater_reliability": {},
            "confusion_matrices": {},
            "inferred_items": [],
        }

    label_to_idx = {lbl: idx for idx, lbl in enumerate(labels)}

    # Initialize item posteriors with majority-vote distributions
    posteriors: list[list[float]] = []
    for obs in observations:
        dist = [0.0] * k
        for lbl in obs.values():
            dist[label_to_idx[lbl]] += 1.0
        total = sum(dist) or 1.0
        posteriors.append([v / total for v in dist])

    priors = [1.0 / k] * k
    confusion: dict[str, list[list[float]]] = {
        r: [[0.0] * k for _ in range(k)] for r in raters
    }

    iterations = 0
    for it in range(1, max_iter + 1):
        iterations = it
        # M-step: update class priors and rater confusion matrices
        priors = [
            max(sum(posteriors[i][c] for i in range(n)) / n, smoothing)
            for c in range(k)
        ]
        prior_sum = sum(priors)
        priors = [p / prior_sum for p in priors]

        for r in raters:
            mat = [[smoothing] * k for _ in range(k)]
            for i, obs in enumerate(observations):
                if r not in obs:
                    continue
                j = label_to_idx[obs[r]]
                for c in range(k):
                    mat[c][j] += posteriors[i][c]
            for c in range(k):
                row_sum = sum(mat[c]) or 1.0
                mat[c] = [v / row_sum for v in mat[c]]
            confusion[r] = mat

        # E-step: update item posteriors using Bayes' rule
        max_delta = 0.0
        new_posteriors: list[list[float]] = []
        for i, obs in enumerate(observations):
            log_probs = [math.log(max(priors[c], 1e-12)) for c in range(k)]
            for r, lbl in obs.items():
                j = label_to_idx[lbl]
                for c in range(k):
                    log_probs[c] += math.log(max(confusion[r][c][j], 1e-12))
            max_lp = max(log_probs)
            exps = [math.exp(lp - max_lp) for lp in log_probs]
            denom = sum(exps) or 1.0
            norm = [e / denom for e in exps]
            for c in range(k):
                max_delta = max(max_delta, abs(norm[c] - posteriors[i][c]))
            new_posteriors.append(norm)

        posteriors = new_posteriors
        if max_delta < tol:
            break

    rater_reliability: dict[str, float] = {}
    confusion_out: dict[str, dict[str, dict[str, float]]] = {}
    for r in raters:
        diag_acc = sum(priors[c] * confusion[r][c][c] for c in range(k))
        rater_reliability[r] = round(diag_acc, 4)
        confusion_out[r] = {
            labels[c]: {labels[j]: round(confusion[r][c][j], 4) for j in range(k)}
            for c in range(k)
        }

    inferred_items: list[dict[str, Any]] = []
    for i, obs in enumerate(observations):
        best_c = max(range(k), key=lambda c: posteriors[i][c])
        votes = list(obs.values())
        inferred_items.append(
            {
                "index": i,
                "consensus_label": labels[best_c],
                "posterior_confidence": round(posteriors[i][best_c], 4),
                "entropy": compute_label_entropy(votes),
                "posteriors": {
                    labels[c]: round(posteriors[i][c], 4) for c in range(k)
                },
            }
        )

    return {
        "item_count": n,
        "raters": raters,
        "labels": labels,
        "iterations": iterations,
        "class_priors": {labels[c]: round(priors[c], 4) for c in range(k)},
        "rater_reliability": rater_reliability,
        "confusion_matrices": confusion_out,
        "inferred_items": inferred_items,
    }
