from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import ALLOWED_ORIGIN_REGEX, settings
from app.db import init_db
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
        "meter_event_name": settings.stripe_meter_event_name,
    }
