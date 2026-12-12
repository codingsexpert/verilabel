import re
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import Organization
from app.services.stripe_service import (
    StripeConfigurationError,
    StripeGatewayError,
    create_subscription_checkout,
    finalize_cycle_invoice,
    get_billing_summary,
    sync_checkout_session,
)

router = APIRouter(prefix="/api/stripe", tags=["stripe"])

_ALLOWED_ORIGIN_RE = re.compile(
    r"^https?://(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|"
    r"192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[^/]+\.local)(:\d+)?$"
)


def _resolve_safe_origin(request: Request) -> str | None:
    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if origin and (
        origin == settings.frontend_url.rstrip("/")
        or _ALLOWED_ORIGIN_RE.match(origin)
    ):
        return origin
    return None


class OrgActionRequest(BaseModel):
    organization_id: UUID


class SyncSessionRequest(BaseModel):
    session_id: str


def _get_org_or_404(org_id: UUID, db: Session) -> Organization:
    org = db.get(Organization, org_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found.",
        )
    return org


@router.post("/checkout")
def start_checkout(
    payload: OrgActionRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Create a Stripe Hosted Checkout Session for the metered subscription."""
    org = _get_org_or_404(payload.organization_id, db)
    try:
        return create_subscription_checkout(
            org, db, frontend_origin=_resolve_safe_origin(request)
        )
    except StripeConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except StripeGatewayError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc


@router.post("/sync-session")
def sync_session_after_redirect(
    payload: SyncSessionRequest,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Sync Checkout Session state when returning from Stripe Hosted Checkout."""
    try:
        org = sync_checkout_session(payload.session_id, db)
    except StripeConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except StripeGatewayError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc

    return {
        "organization_id": str(org.id),
        "stripe_customer_id": org.stripe_customer_id,
        "stripe_subscription_id": org.stripe_subscription_id,
        "subscription_status": org.subscription_status,
    }


@router.post("/finalize-demo-invoice")
def finalize_demo_cycle_invoice(
    payload: OrgActionRequest,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Close and finalize a Stripe invoice for un-invoiced verified batches."""
    org = _get_org_or_404(payload.organization_id, db)
    try:
        return finalize_cycle_invoice(org, db)
    except StripeConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except StripeGatewayError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc


@router.get("/billing-summary")
def billing_summary(
    organization_id: UUID = Query(...),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Return live Stripe meter summaries, upcoming invoice, credit notes, and webhook logs."""
    org = _get_org_or_404(organization_id, db)
    return get_billing_summary(org, db)
