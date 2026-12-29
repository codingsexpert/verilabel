"""In-memory LLM FinOps, token usage, cost, and latency percentile telemetry."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import threading
from typing import Any

# Pricing in USD per 1M tokens (approximate list prices for cost tracking)
MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini-flash-lite-latest": (0.10, 0.40),
    "gemini-2.0-flash-lite": (0.075, 0.30),
    "openai/gpt-oss-20b": (0.075, 0.30),
    "llama-3.3-70b-versatile": (0.59, 0.79),
    "heuristic": (0.0, 0.0),
}

_MAX_RECORDS = 1000


@dataclass(frozen=True)
class LLMCallRecord:
    provider: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: float
    cost_usd: float
    is_fallback: bool
    items_processed: int


_lock = threading.Lock()
_records: deque[LLMCallRecord] = deque(maxlen=_MAX_RECORDS)


def estimate_cost_usd(
    model: str, prompt_tokens: int, completion_tokens: int
) -> float:
    """Estimate USD cost for an LLM call using model token pricing."""
    in_rate, out_rate = MODEL_PRICING_PER_1M.get(model, (0.10, 0.40))
    return (
        (max(prompt_tokens, 0) / 1_000_000.0) * in_rate
        + (max(completion_tokens, 0) / 1_000_000.0) * out_rate
    )


def estimate_tokens(text: str) -> int:
    """Fast heuristic token estimate (~4 chars/token) when provider omits usage."""
    if not text:
        return 0
    return max(1, (len(text) + 3) // 4)


def record_llm_call(
    *,
    provider: str,
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
    latency_ms: float,
    is_fallback: bool = False,
    items_processed: int = 0,
) -> LLMCallRecord:
    """Record a single LLM invocation for FinOps and latency reporting."""
    cost = estimate_cost_usd(model, prompt_tokens, completion_tokens)
    rec = LLMCallRecord(
        provider=provider,
        model=model,
        prompt_tokens=max(0, prompt_tokens),
        completion_tokens=max(0, completion_tokens),
        latency_ms=max(0.0, latency_ms),
        cost_usd=cost,
        is_fallback=is_fallback,
        items_processed=max(0, items_processed),
    )
    with _lock:
        _records.append(rec)
    return rec


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return round(sorted_vals[0], 2)
    idx = (len(sorted_vals) - 1) * (pct / 100.0)
    lo = int(idx)
    hi = min(lo + 1, len(sorted_vals) - 1)
    frac = idx - lo
    val = sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac
    return round(val, 2)


def get_llm_telemetry_summary() -> dict[str, Any]:
    """Return aggregated FinOps metrics, latency percentiles, and unit economics."""
    with _lock:
        snapshot = list(_records)

    if not snapshot:
        return {
            "total_calls": 0,
            "total_items_processed": 0,
            "total_prompt_tokens": 0,
            "total_completion_tokens": 0,
            "total_cost_usd": 0.0,
            "fallback_rate_pct": 0.0,
            "latency_p50_ms": 0.0,
            "latency_p95_ms": 0.0,
            "cost_per_1k_items_usd": 0.0,
            "by_provider": {},
        }

    total_calls = len(snapshot)
    total_items = sum(r.items_processed for r in snapshot)
    total_pt = sum(r.prompt_tokens for r in snapshot)
    total_ct = sum(r.completion_tokens for r in snapshot)
    total_cost = sum(r.cost_usd for r in snapshot)
    fallbacks = sum(1 for r in snapshot if r.is_fallback)
    latencies = sorted(r.latency_ms for r in snapshot)

    by_provider: dict[str, dict[str, Any]] = {}
    for r in snapshot:
        bucket = by_provider.setdefault(
            r.provider,
            {
                "calls": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "cost_usd": 0.0,
                "items_processed": 0,
            },
        )
        bucket["calls"] += 1
        bucket["prompt_tokens"] += r.prompt_tokens
        bucket["completion_tokens"] += r.completion_tokens
        bucket["cost_usd"] = round(bucket["cost_usd"] + r.cost_usd, 6)
        bucket["items_processed"] += r.items_processed

    cost_per_1k = (total_cost / total_items) * 1000.0 if total_items > 0 else 0.0

    return {
        "total_calls": total_calls,
        "total_items_processed": total_items,
        "total_prompt_tokens": total_pt,
        "total_completion_tokens": total_ct,
        "total_cost_usd": round(total_cost, 6),
        "fallback_rate_pct": round((fallbacks / total_calls) * 100.0, 2),
        "latency_p50_ms": _percentile(latencies, 50),
        "latency_p95_ms": _percentile(latencies, 95),
        "cost_per_1k_items_usd": round(cost_per_1k, 4),
        "by_provider": by_provider,
    }


def reset_llm_telemetry() -> None:
    """Clear recorded telemetry (primarily for tests)."""
    with _lock:
        _records.clear()
