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
