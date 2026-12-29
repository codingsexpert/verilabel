from app.services.llm_telemetry import (
    get_llm_telemetry_summary,
    record_llm_call,
    reset_llm_telemetry,
)


def test_llm_telemetry_aggregates_cost_latency_and_fallback_rate() -> None:
    reset_llm_telemetry()
    record_llm_call(
        provider="gemini",
        model="gemini-flash-lite-latest",
        prompt_tokens=1000,
        completion_tokens=200,
        latency_ms=120.0,
        is_fallback=False,
        items_processed=10,
    )
    record_llm_call(
        provider="groq",
        model="openai/gpt-oss-20b",
        prompt_tokens=1000,
        completion_tokens=200,
        latency_ms=80.0,
        is_fallback=True,
        items_processed=10,
    )
    summary = get_llm_telemetry_summary()
    assert summary["total_calls"] == 2
    assert summary["total_items_processed"] == 20
    assert summary["fallback_rate_pct"] == 50.0
    assert summary["latency_p50_ms"] == 100.0
    assert summary["latency_p95_ms"] > 100.0
    assert summary["total_cost_usd"] > 0
    assert "gemini" in summary["by_provider"]
    assert "groq" in summary["by_provider"]
    reset_llm_telemetry()


def test_prompt_registry_and_regression_gate() -> None:
    from app.services.prompt_registry import (
        check_macro_f1_regression,
        get_active_prompt,
        list_prompts,
    )

    prompts = list_prompts()
    assert len(prompts) >= 2
    assert any(p["is_active"] for p in prompts)
    active = get_active_prompt()
    assert len(active.sha256_short) == 12

    ok = check_macro_f1_regression(0.90, 0.89, max_drop=0.02)
    assert ok["passed"] is True
    fail = check_macro_f1_regression(0.90, 0.82, max_drop=0.02)
    assert fail["passed"] is False


def test_hybrid_retrieve_rrf_ranks_relevant_doc_first() -> None:
    from app.services.hybrid_retrieval import hybrid_retrieve

    corpus = [
        {"id": "1", "text": "Refund processed for delayed delivery package"},
        {"id": "2", "text": "Amazing product quality and super fast shipping"},
        {"id": "3", "text": "Invoice billing address needs update"},
    ]
    hits = hybrid_retrieve("delivery package delayed refund", corpus, top_k=2)
    assert len(hits) == 2
    assert hits[0]["id"] == "1"
    assert hits[0]["rrf_score"] > hits[1]["rrf_score"]


def test_conformal_prediction_quantile_and_sets() -> None:
    from app.services.conformal import (
        calibrate_conformal_quantile,
        predict_conformal_set,
    )

    # Strong calibration model -> tight quantile & singleton set
    q_tight = calibrate_conformal_quantile([0.95, 0.92, 0.90, 0.88, 0.94], alpha=0.1)
    assert q_tight <= 0.15
    single = predict_conformal_set({"Pos": 0.92, "Neg": 0.08}, q_tight)
    assert single["prediction_set"] == ["Pos"]
    assert single["ambiguous"] is False

    # Ambiguous item produces multi-label prediction set guaranteeing coverage
    ambig = predict_conformal_set({"Pos": 0.52, "Neg": 0.48}, q_hat=0.55)
    assert ambig["set_size"] == 2
    assert ambig["ambiguous"] is True


def test_ops_metrics_telemetry_and_prompt_endpoints() -> None:
    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 200
        metrics_resp = client.get("/metrics")
        assert metrics_resp.status_code == 200
        assert "verilabel_http_requests_total" in metrics_resp.text
        assert "verilabel_llm_cost_usd_total" in metrics_resp.text

        tel_resp = client.get("/api/ops/llm-telemetry")
        assert tel_resp.status_code == 200
        assert "latency_p95_ms" in tel_resp.json()

        prompt_resp = client.get("/api/ops/prompts")
        assert prompt_resp.status_code == 200
        assert len(prompt_resp.json()["prompts"]) >= 2
