from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings

app = FastAPI(
    title="VeriLabel API",
    description="Quality-gated AI data labelling platform with Stripe billing meters and credit notes.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict[str, object]:
    """Return service health and configuration readiness (without exposing secrets)."""
    return {
        "status": "ok",
        "service": "verilabel-api",
        "stripe_configured": settings.is_stripe_configured,
        "database_configured": settings.is_database_configured,
        "meter_event_name": settings.stripe_meter_event_name,
    }
