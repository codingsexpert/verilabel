from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session
import stripe

from app.config import settings
from app.db import get_db
from app.models import Batch, CreditNoteRecord, Organization, WebhookEvent
from app.services.stripe_service import as_dict

router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


def _find_org(
    db: Session,
    org_id: str | None = None,
    customer_id: str | None = None,
    subscription_id: str | None = None,
) -> Organization | None:
    if org_id:
        try:
            org = db.get(Organization, UUID(org_id))
        except ValueError:
            org = None
        if org is not None:
            return org
    if customer_id:
        org = db.scalar(
            select(Organization).where(Organization.stripe_customer_id == customer_id)
        )
        if org is not None:
            return org
    if subscription_id:
        return db.scalar(
            select(Organization).where(
                Organization.stripe_subscription_id == subscription_id
            )
        )
    return None


@router.post("/stripe")
async def stripe_webhook(
    request: Request,
    stripe_signature: str | None = Header(default=None, alias="stripe-signature"),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Verify Stripe webhook signature, deduplicate by event.id, and sync DB state."""
    webhook_secret = settings.stripe_webhook_secret.strip()
    if not webhook_secret or "replace_me" in webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="STRIPE_WEBHOOK_SECRET is not configured.",
        )

    if not stripe_signature:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing stripe-signature header.",
        )

    raw_payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(
            payload=raw_payload,
            sig_header=stripe_signature,
            secret=webhook_secret,
        )
    except (ValueError, stripe.SignatureVerificationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid Stripe webhook signature: {exc}",
        ) from exc

    event_id = str(event["id"])
    event_type = str(event["type"])

    # Idempotency guard: ignore duplicate event deliveries
    if db.get(WebhookEvent, event_id) is not None:
        return {"received": True, "duplicate": True, "event_id": event_id}

    obj = as_dict(event["data"]["object"])
    metadata = obj.get("metadata") or {}
    summary = f"Processed {event_type}"

    if event_type == "checkout.session.completed":
        org = _find_org(
            db,
            org_id=metadata.get("org_id"),
            customer_id=obj.get("customer"),
        )
        if org is not None:
            if obj.get("customer"):
                org.stripe_customer_id = str(obj["customer"])
            if obj.get("subscription"):
                org.stripe_subscription_id = str(obj["subscription"])
            org.subscription_status = "active"
            summary = f"Activated subscription for {org.name}"

    elif event_type == "customer.subscription.updated":
        org = _find_org(
            db,
            org_id=metadata.get("org_id"),
            customer_id=obj.get("customer"),
            subscription_id=obj.get("id"),
        )
        if org is not None:
            org.subscription_status = str(obj.get("status") or org.subscription_status)
            summary = f"Updated subscription status -> {org.subscription_status}"

    elif event_type == "customer.subscription.deleted":
        org = _find_org(
            db,
            org_id=metadata.get("org_id"),
            customer_id=obj.get("customer"),
            subscription_id=obj.get("id"),
        )
        if org is not None:
            org.subscription_status = "canceled"
            summary = f"Subscription canceled for {org.name}"

    elif event_type == "invoice.payment_failed":
        org = _find_org(db, customer_id=obj.get("customer"))
        if org is not None:
            org.subscription_status = "past_due"
            summary = f"Payment failed on invoice {obj.get('id')} for {org.name}"

    elif event_type in ("invoice.finalized", "invoice.paid"):
        org = _find_org(db, customer_id=obj.get("customer"))
        invoice_id = obj.get("id")
        if org is not None and invoice_id:
            if event_type == "invoice.paid" and org.subscription_status == "past_due":
                org.subscription_status = "active"
            unlinked = list(
                db.scalars(
                    select(Batch).where(
                        Batch.organization_id == org.id,
                        Batch.status == "verified_billed",
                        Batch.stripe_invoice_id.is_(None),
                    )
                ).all()
            )
            for batch in unlinked:
                batch.stripe_invoice_id = str(invoice_id)
            summary = (
                f"{event_type} ({invoice_id}) synced; linked {len(unlinked)} batches"
            )

    elif event_type == "credit_note.created":
        cn_id = str(obj.get("id") or "")
        existing_cn = db.scalar(
            select(CreditNoteRecord).where(
                CreditNoteRecord.stripe_credit_note_id == cn_id
            )
        )
        if existing_cn is not None:
            existing_cn.status = str(obj.get("status") or "issued")
        summary = f"Credit note {cn_id} recorded (${(obj.get('amount') or 0) / 100:.2f})"

    db.add(
        WebhookEvent(
            id=event_id,
            event_type=event_type,
            summary=summary,
        )
    )
    db.commit()
    return {"received": True, "duplicate": False, "event_id": event_id, "summary": summary}


@router.get("/events")
def list_webhook_events(db: Session = Depends(get_db)) -> list[dict[str, object]]:
    """Return recent processed Stripe webhook events for live UI observability."""
    events = list(
        db.scalars(
            select(WebhookEvent).order_by(WebhookEvent.processed_at.desc()).limit(20)
        ).all()
    )
    return [
        {
            "id": evt.id,
            "event_type": evt.event_type,
            "summary": evt.summary,
            "processed_at": evt.processed_at.isoformat(),
        }
        for evt in events
    ]
