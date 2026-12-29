"""Zero-dependency Prometheus metrics collector for FastAPI observability."""

from __future__ import annotations

from collections import Counter
import threading

from app.services.llm_telemetry import get_llm_telemetry_summary

_lock = threading.Lock()
_request_count = 0
_error_count = 0
_total_latency_ms = 0.0
_status_counts: Counter[str] = Counter()


def record_http_request(status_code: int, latency_ms: float) -> None:
    """Record one HTTP request outcome and duration."""
    global _request_count, _error_count, _total_latency_ms
    with _lock:
        _request_count += 1
        if status_code >= 500:
            _error_count += 1
        _total_latency_ms += max(0.0, latency_ms)
        _status_counts[f"{status_code // 100}xx"] += 1


def render_prometheus_metrics() -> str:
    """Render metrics in Prometheus text exposition format (v0.0.4)."""
    with _lock:
        req = _request_count
        errs = _error_count
        avg_ms = (_total_latency_ms / req) if req > 0 else 0.0
        statuses = dict(_status_counts)

    llm = get_llm_telemetry_summary()
    lines = [
        "# HELP verilabel_http_requests_total Total HTTP requests served.",
        "# TYPE verilabel_http_requests_total counter",
        f"verilabel_http_requests_total {req}",
        "# HELP verilabel_http_errors_5xx_total Total HTTP 5xx server errors.",
        "# TYPE verilabel_http_errors_5xx_total counter",
        f"verilabel_http_errors_5xx_total {errs}",
        "# HELP verilabel_http_request_latency_avg_ms Average HTTP request latency in ms.",
        "# TYPE verilabel_http_request_latency_avg_ms gauge",
        f"verilabel_http_request_latency_avg_ms {avg_ms:.2f}",
        "# HELP verilabel_llm_calls_total Total LLM calls recorded.",
        "# TYPE verilabel_llm_calls_total counter",
        f"verilabel_llm_calls_total {llm['total_calls']}",
        "# HELP verilabel_llm_cost_usd_total Estimated cumulative LLM cost in USD.",
        "# TYPE verilabel_llm_cost_usd_total gauge",
        f"verilabel_llm_cost_usd_total {llm['total_cost_usd']:.6f}",
        "# HELP verilabel_llm_fallback_rate_pct Percentage of LLM calls routed to fallback.",
        "# TYPE verilabel_llm_fallback_rate_pct gauge",
        f"verilabel_llm_fallback_rate_pct {llm['fallback_rate_pct']:.2f}",
    ]
    for status_class, count in sorted(statuses.items()):
        lines.append(
            f'verilabel_http_responses_total{{class="{status_class}"}} {count}'
        )
    return "\n".join(lines) + "\n"
