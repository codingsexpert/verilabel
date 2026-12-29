from app.services.ai_advanced import compute_confidence_calibration


def test_confidence_calibration_perfectly_calibrated() -> None:
    preds = [
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": True},
        {"confidence": 0.9, "correct": False},
    ]
    res = compute_confidence_calibration(preds, num_bins=5)
    assert res["sample_count"] == 10
    assert res["ece"] == 0.0
    assert res["accuracy"] == 0.9
    assert res["calibration_status"] == "well_calibrated"


def test_confidence_calibration_detects_overconfidence() -> None:
    preds = [
        {"confidence": 95, "correct": False},
        {"confidence": 92, "correct": False},
        {"confidence": 90, "correct": True},
        {"confidence": 88, "correct": False},
    ]
    res = compute_confidence_calibration(preds, num_bins=5)
    assert res["ece"] > 0.5
    assert res["brier_score"] > 0.5
    assert res["calibration_status"] == "overconfident_or_miscalibrated"


def test_confidence_calibration_empty() -> None:
    res = compute_confidence_calibration([])
    assert res["sample_count"] == 0
    assert res["calibration_status"] == "insufficient_data"


def test_optimize_selective_threshold_picks_highest_safe_coverage() -> None:
    from app.services.ai_advanced import optimize_selective_threshold

    preds = [
        {"confidence": 0.95, "correct": True},
        {"confidence": 0.90, "correct": True},
        {"confidence": 0.85, "correct": True},
        {"confidence": 0.80, "correct": True},
        {"confidence": 0.72, "correct": False},
        {"confidence": 0.60, "correct": False},
        {"confidence": 0.55, "correct": True},
    ]
    res = optimize_selective_threshold(preds, max_error_rate=0.05)
    assert res["recommended_threshold"] == 0.8
    assert res["recommended_coverage"] == round(4 / 7, 4)
    assert res["recommended_error_rate"] == 0.0
    assert len(res["curve"]) == 10
