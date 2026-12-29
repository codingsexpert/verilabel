from contextlib import asynccontextmanager
import time
import uuid

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.config import ALLOWED_ORIGIN_REGEX, settings
from app.db import init_db
from app.services.llm_telemetry import get_llm_telemetry_summary
from app.services.metrics import record_http_request, render_prometheus_metrics
from app.services.prompt_registry import list_prompts
from app.routers.api_keys import router as api_keys_router
from app.routers.auth_routes import router as auth_router
from app.routers.batches import router as batches_router
from app.routers.orgs import router as orgs_router
from app.routers.payouts import router as payouts_router
from app.routers.storage import router as storage_router
from app.routers.stripe_routes import router as stripe_router
from app.routers.webhooks import router as webhooks_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ensure database tables exist on startup."""
    init_db()
    yield


app = FastAPI(
    title="VeriLabel API",
    description="Quality-gated AI data labelling platform with Stripe billing meters and credit notes.",
    version="0.3.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url.strip().rstrip("/")]
    if settings.frontend_url.strip()
    else [],
    allow_origin_regex=ALLOWED_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_timing_middleware(request: Request, call_next):
    """Attach baseline security headers, request ID, and latency timing."""
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - started) * 1000.0
    record_http_request(response.status_code, elapsed_ms)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Response-Time-Ms"] = f"{elapsed_ms:.2f}"
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if settings.is_production:
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
        )
    return response

app.include_router(auth_router)
app.include_router(api_keys_router)
app.include_router(orgs_router)
app.include_router(storage_router)
app.include_router(payouts_router)
app.include_router(batches_router)
app.include_router(stripe_router)
app.include_router(webhooks_router)


@app.get("/health")
@app.get("/api/health")
def health_check() -> dict[str, object]:
    """Return service health and configuration readiness (without exposing secrets)."""
    return {
        "status": "ok",
        "service": "verilabel-api",
        "stripe_configured": settings.is_stripe_configured,
        "database_configured": settings.is_database_configured,
        "database_mode": (
            "configured" if settings.is_database_configured else "local_sqlite_fallback"
        ),
        "strong_secrets_configured": settings.has_strong_secrets,
        "meter_event_name": settings.stripe_meter_event_name,
    }


@app.get("/metrics")
def prometheus_metrics() -> Response:
    """Expose Prometheus text-format metrics for HTTP and LLM observability."""
    return Response(
        content=render_prometheus_metrics(),
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )


@app.get("/api/ops/llm-telemetry")
def ops_llm_telemetry() -> dict[str, object]:
    """Return aggregated LLM FinOps, token usage, cost, and latency percentiles."""
    return get_llm_telemetry_summary()


@app.get("/api/ops/prompts")
def ops_list_prompts() -> dict[str, object]:
    """Return registered prompt versions and SHA-256 hashes for LLMOps auditing."""
    return {"prompts": list_prompts()}
