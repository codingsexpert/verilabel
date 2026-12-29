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


def test_detect_label_drift_stable_vs_shifted() -> None:
    from app.services.ai_advanced import detect_label_drift

    stable = detect_label_drift(
        ["Pos", "Pos", "Neg", "Neg"],
        ["Pos", "Pos", "Neg", "Neg"],
    )
    assert stable["js_divergence"] == 0.0
    assert stable["psi"] == 0.0
    assert stable["drift_status"] == "stable"

    shifted = detect_label_drift(
        ["Pos"] * 8 + ["Neg"] * 2,
        ["Pos"] * 2 + ["Neg"] * 8,
    )
    assert shifted["js_divergence"] > 0.2
    assert shifted["psi"] >= 0.25
    assert shifted["drift_status"] == "significant_drift"


def test_label_entropy_unanimous_vs_split() -> None:
    from app.services.ai_advanced import compute_label_entropy

    assert compute_label_entropy(["Pos", "Pos", "Pos"]) == 0.0
    assert compute_label_entropy(["Pos", "Neg"]) == 1.0
    mid = compute_label_entropy(["Pos", "Pos", "Neg"])
    assert 0.8 < mid < 1.0


def test_dawid_skene_em_identifies_noisy_rater() -> None:
    from app.services.ai_advanced import dawid_skene_em

    # Two reliable raters (human, gemini) agree; noisy_bot flips every label
    observations = [
        {"human": "Pos", "gemini": "Pos", "noisy_bot": "Neg"},
        {"human": "Pos", "gemini": "Pos", "noisy_bot": "Neg"},
        {"human": "Pos", "gemini": "Pos", "noisy_bot": "Neg"},
        {"human": "Neg", "gemini": "Neg", "noisy_bot": "Pos"},
        {"human": "Neg", "gemini": "Neg", "noisy_bot": "Pos"},
        {"human": "Neg", "gemini": "Neg", "noisy_bot": "Pos"},
    ]
    res = dawid_skene_em(observations)
    assert res["item_count"] == 6
    assert res["rater_reliability"]["human"] > 0.95
    assert res["rater_reliability"]["gemini"] > 0.95
    assert res["rater_reliability"]["noisy_bot"] < 0.1
    assert [it["consensus_label"] for it in res["inferred_items"]] == [
        "Pos",
        "Pos",
        "Pos",
        "Neg",
        "Neg",
        "Neg",
    ]


def test_advanced_ai_endpoints_smoke(tmp_path) -> None:
    from collections.abc import Generator
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session, sessionmaker
    from app.db import Base, get_db
    from app.main import app

    db_file = tmp_path / "test_ai_adv_api.db"
    engine = create_engine(
        f"sqlite:///{db_file}", connect_args={"check_same_thread": False}
    )
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            client.post("/api/demo/seed")
            batches = client.get("/api/batches").json()
            assert batches
            batch_id = batches[0]["id"]

            drift = client.get(f"/api/batches/{batch_id}/drift")
            assert drift.status_code == 200
            assert "js_divergence" in drift.json()
            assert "psi" in drift.json()

            cal = client.post(f"/api/batches/{batch_id}/calibration?max_error_rate=0.05")
            assert cal.status_code == 200
            assert "ece" in cal.json()["calibration"]
            assert "curve" in cal.json()["selective_classification"]

            ds = client.post(f"/api/batches/{batch_id}/dawid-skene")
            assert ds.status_code == 200
            assert "rater_reliability" in ds.json()
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()
