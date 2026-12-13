from dataclasses import dataclass
import time
from typing import Any
from uuid import UUID

import stripe
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Batch, CreditNoteRecord, Organization, WebhookEvent


class StripeConfigurationError(RuntimeError):
    """Raised when a Stripe operation is requested without required env configuration."""


class StripeGatewayError(RuntimeError):
    """Raised when the Stripe API rejects a request or returns an unexpected error."""


def as_dict(obj: Any) -> dict[str, Any]:
    """Convert StripeObject instances into plain Python dicts safely."""
    if isinstance(obj, dict):
        return obj
    if hasattr(obj, "to_dict"):
        return obj.to_dict()
    return vars(obj) if hasattr(obj, "__dict__") else {}


def configure_stripe() -> None:
    """Validate and configure the Stripe Python SDK API key."""
    if not settings.is_stripe_configured:
        raise StripeConfigurationError(
            "STRIPE_SECRET_KEY is not configured. Add your test key in backend/.env."
        )
    stripe.api_key = settings.stripe_secret_key.strip()


DEFAULT_EXPORT_ADDRESS = {
    "line1": "548 Market St",
    "city": "San Francisco",
    "state": "CA",
    "postal_code": "94104",
    "country": "US",
}


def _build_customer_address(country: str | None) -> dict[str, str]:
    clean_country = (country or "US").strip().upper()
    if clean_country == "US":
        return dict(DEFAULT_EXPORT_ADDRESS)
    return {
        "line1": "100 Global AI Way",
        "city": "London",
        "postal_code": "EC1A 1BB",
        "country": clean_country,
    }


def ensure_stripe_customer(org: Organization, db: Session) -> str:
    """Return existing Stripe customer ID or create and persist a new Stripe Customer."""
    if org.stripe_customer_id:
        return org.stripe_customer_id

    configure_stripe()
    try:
        customer = stripe.Customer.create(
            name=org.name,
            email=org.email,
            address=_build_customer_address(org.country),
            metadata={"org_id": str(org.id), "country": org.country},
        )
    except stripe.StripeError as exc:
        raise StripeGatewayError(f"Failed to create Stripe customer: {exc}") from exc

    org.stripe_customer_id = customer.id
    db.commit()
    db.refresh(org)
    return customer.id


def create_subscription_checkout(
    org: Organization,
    db: Session,
    frontend_origin: str | None = None,
) -> dict[str, str]:
    """Create a Hosted Stripe Checkout Session for the metered subscription."""
    configure_stripe()
    price_id = settings.stripe_metered_price_id.strip()
    if not price_id or "replace_me" in price_id:
        raise StripeConfigurationError(
            "STRIPE_METERED_PRICE_ID is not configured in backend/.env."
        )

    base_url = (frontend_origin or settings.frontend_url).rstrip("/")
    customer_id = ensure_stripe_customer(org, db)
    try:
        session = stripe.checkout.Session.create(
            customer=customer_id,
            mode="subscription",
            line_items=[{"price": price_id}],
            billing_address_collection="required",
            customer_update={"address": "auto", "name": "auto"},
            success_url=(
                f"{base_url}/client"
                "?checkout=success&session_id={CHECKOUT_SESSION_ID}"
            ),
            cancel_url=f"{base_url}/client?checkout=canceled",
            metadata={"org_id": str(org.id)},
            subscription_data={"metadata": {"org_id": str(org.id)}},
        )
    except stripe.StripeError as exc:
        raise StripeGatewayError(f"Failed to create Checkout Session: {exc}") from exc

    if not session.url:
        raise StripeGatewayError("Stripe Checkout Session did not return a redirect URL.")

    return {"session_id": session.id, "checkout_url": session.url}


def sync_checkout_session(session_id: str, db: Session) -> Organization:
    """Retrieve a Checkout Session and sync subscription state into DB."""
    configure_stripe()
    try:
        session = stripe.checkout.Session.retrieve(session_id)
    except stripe.StripeError as exc:
        raise StripeGatewayError(f"Failed to retrieve Checkout Session: {exc}") from exc

    session_data = as_dict(session)
    org_id = (session_data.get("metadata") or {}).get("org_id")
    customer_id = session_data.get("customer")
    subscription_id = session_data.get("subscription")

    org: Organization | None = None
    if org_id:
        try:
            org = db.get(Organization, UUID(org_id))
        except ValueError:
            org = None
    if org is None and customer_id:
        org = db.scalar(
            select(Organization).where(Organization.stripe_customer_id == customer_id)
        )
    if org is None:
        raise StripeGatewayError("Could not match Checkout Session to any organization.")

    if customer_id and not org.stripe_customer_id:
        org.stripe_customer_id = str(customer_id)
    if subscription_id:
        org.stripe_subscription_id = str(subscription_id)
    if session_data.get("status") == "complete":
        org.subscription_status = "active"

    db.commit()
    db.refresh(org)
    return org


def record_verified_labels_meter_event(
    org: Organization,
    batch: Batch,
    billable_count: int,
    db: Session,
) -> str:
    """Send an idempotent Stripe Billing Meter Event for QA-verified labels."""
    meter_identifier = f"batch_{batch.id}_verified"
    if not settings.is_stripe_configured:
        return meter_identifier

    customer_id = ensure_stripe_customer(org, db)
    try:
        stripe.billing.MeterEvent.create(
            event_name=settings.stripe_meter_event_name,
            payload={
                "stripe_customer_id": customer_id,
                "value": str(billable_count),
            },
            identifier=meter_identifier,
            timestamp=int(time.time()),
        )
    except stripe.StripeError as exc:
        raise StripeGatewayError(f"Failed to send Stripe meter event: {exc}") from exc

    return meter_identifier


def finalize_cycle_invoice(org: Organization, db: Session) -> dict[str, Any]:
    """Create and finalize a Stripe invoice for un-invoiced verified batches (demo cycle close)."""
    configure_stripe()
    customer_id = ensure_stripe_customer(org, db)

    unbilled_batches = list(
        db.scalars(
            select(Batch).where(
                Batch.organization_id == org.id,
                Batch.status == "verified_billed",
                Batch.stripe_invoice_id.is_(None),
                Batch.billable_count > 0,
            )
        ).all()
    )
    if not unbilled_batches:
        raise StripeGatewayError(
            "No un-invoiced verified batches found to finalize."
        )

    total_labels = sum(b.billable_count for b in unbilled_batches)
    amount_cents = total_labels * settings.label_price_cents

    try:
        invoice = stripe.Invoice.create(
            customer=customer_id,
            currency="usd",
            collection_method="charge_automatically",
            auto_advance=False,
            description=(
                f"VeriLabel QA-Verified Batch Cycle ({len(unbilled_batches)} batches, "
                f"{total_labels} labels)"
            ),
            metadata={"org_id": str(org.id), "demo_cycle": "true"},
        )
        stripe.InvoiceItem.create(
            customer=customer_id,
            invoice=invoice.id,
            amount=amount_cents,
            currency="usd",
            description=f"{total_labels} QA-Verified AI Data Labels @ ${settings.label_price_cents / 100:.2f}/label",
        )
        finalized = stripe.Invoice.finalize_invoice(invoice.id)
        try:
            finalized = stripe.Invoice.pay(finalized.id)
        except stripe.StripeError:
            # Customer may not have a default payment method attached yet; open invoice still supports credit notes.
            pass
    except stripe.StripeError as exc:
        raise StripeGatewayError(f"Failed to finalize demo cycle invoice: {exc}") from exc

    for batch in unbilled_batches:
        batch.stripe_invoice_id = finalized.id
    db.commit()

    return {
        "invoice_id": finalized.id,
        "status": finalized.status,
        "amount_due": finalized.amount_due,
        "amount_paid": finalized.amount_paid,
        "hosted_invoice_url": finalized.hosted_invoice_url,
        "batches_linked": len(unbilled_batches),
    }


@dataclass(frozen=True)
class CreditIssuanceResult:
    stripe_credit_id: str
    stripe_invoice_id: str | None
    mode: str


def issue_credit_for_rejected_batch(
    org: Organization,
    batch: Batch,
    amount_cents: int,
    reason: str,
    db: Session,
) -> CreditIssuanceResult:
    """Issue a Stripe Credit Note (if invoiced) or Customer Balance credit for a rejected batch."""
    if not settings.is_stripe_configured:
        return CreditIssuanceResult(
            stripe_credit_id=f"pending_stripe_cn_{batch.id}",
            stripe_invoice_id=batch.stripe_invoice_id,
            mode="local_offline",
        )

    customer_id = ensure_stripe_customer(org, db)

    if batch.stripe_invoice_id:
        try:
            invoice = stripe.Invoice.retrieve(batch.stripe_invoice_id)
            if invoice.status == "paid":
                credit_note = stripe.CreditNote.create(
                    invoice=invoice.id,
                    reason="product_unsatisfactory",
                    credit_amount=amount_cents,
                    memo=f"QA Audit Rejection: {batch.title} — {reason}",
                    metadata={"batch_id": str(batch.id), "org_id": str(org.id)},
                )
                return CreditIssuanceResult(
                    stripe_credit_id=credit_note.id,
                    stripe_invoice_id=invoice.id,
                    mode="credit_note_credit_balance",
                )
            if invoice.status == "open":
                credit_note = stripe.CreditNote.create(
                    invoice=invoice.id,
                    reason="product_unsatisfactory",
                    amount=amount_cents,
                    memo=f"QA Audit Rejection: {batch.title} — {reason}",
                    metadata={"batch_id": str(batch.id), "org_id": str(org.id)},
                )
                return CreditIssuanceResult(
                    stripe_credit_id=credit_note.id,
                    stripe_invoice_id=invoice.id,
                    mode="credit_note_invoice_adjustment",
                )
        except stripe.StripeError as exc:
            raise StripeGatewayError(f"Failed to create Stripe Credit Note: {exc}") from exc

    # Rejected before cycle invoice finalization -> apply direct customer credit balance for next invoice.
    try:
        txn = stripe.Customer.create_balance_transaction(
            customer_id,
            amount=-amount_cents,
            currency="usd",
            description=f"QA Rejection Credit for {batch.title}: {reason}",
            metadata={"batch_id": str(batch.id), "org_id": str(org.id)},
        )
    except stripe.StripeError as exc:
        raise StripeGatewayError(
            f"Failed to create Stripe customer credit balance transaction: {exc}"
        ) from exc

    return CreditIssuanceResult(
        stripe_credit_id=txn.id,
        stripe_invoice_id=None,
        mode="customer_balance_credit",
    )


def get_billing_summary(org: Organization, db: Session) -> dict[str, Any]:
    """Combine local QA/billing ledger with live Stripe meter, invoice, and credit data."""
    batches = list(
        db.scalars(select(Batch).where(Batch.organization_id == org.id)).all()
    )
    local_credit_notes = list(
        db.scalars(
            select(CreditNoteRecord)
            .where(CreditNoteRecord.organization_id == org.id)
            .order_by(CreditNoteRecord.created_at.desc())
        ).all()
    )
    recent_webhooks = list(
        db.scalars(
            select(WebhookEvent).order_by(WebhookEvent.processed_at.desc()).limit(15)
        ).all()
    )

    verified_labels = sum(
        b.billable_count for b in batches if b.status == "verified_billed"
    )
    blocked_batches = sum(1 for b in batches if b.status == "qa_failed_blocked")
    blocked_savings_cents = sum(
        max(0, b.total_items - b.gold_items_count) * settings.label_price_cents
        for b in batches
        if b.status == "qa_failed_blocked"
    )
    rejected_credits_cents = sum(cn.amount_cents for cn in local_credit_notes)

    stripe_data: dict[str, Any] = {
        "connected": settings.is_stripe_configured and bool(org.stripe_customer_id),
        "meter_reported_units": None,
        "customer_balance_cents": 0,
        "upcoming_invoice": None,
        "invoices": [],
        "credit_notes": [],
        "stripe_error": None,
    }

    if settings.is_stripe_configured and org.stripe_customer_id:
        configure_stripe()
        try:
            customer = as_dict(stripe.Customer.retrieve(org.stripe_customer_id))
            stripe_data["customer_balance_cents"] = int(customer.get("balance") or 0)

            # Meter event summaries (look back 30 days)
            meter_id = settings.stripe_meter_id.strip()
            if meter_id and "replace_me" not in meter_id:
                now = int(time.time())
                # Stripe requires start_time/end_time aligned or valid window; wrap safely.
                try:
                    summaries = stripe.billing.Meter.list_event_summaries(
                        meter_id,
                        customer=org.stripe_customer_id,
                        start_time=now - (30 * 86400),
                        end_time=now + 3600,
                    )
                    stripe_data["meter_reported_units"] = sum(
                        float(as_dict(item).get("aggregated_value") or 0)
                        for item in summaries.data
                    )
                except stripe.StripeError:
                    stripe_data["meter_reported_units"] = None

            # Upcoming invoice preview
            if org.stripe_subscription_id:
                try:
                    preview = as_dict(
                        stripe.Invoice.create_preview(
                            customer=org.stripe_customer_id,
                            subscription=org.stripe_subscription_id,
                        )
                    )
                    stripe_data["upcoming_invoice"] = {
                        "amount_due": preview.get("amount_due"),
                        "subtotal": preview.get("subtotal"),
                        "total": preview.get("total"),
                        "currency": preview.get("currency"),
                    }
                except stripe.StripeError:
                    stripe_data["upcoming_invoice"] = None

            invoices = stripe.Invoice.list(customer=org.stripe_customer_id, limit=10)
            stripe_data["invoices"] = [
                {
                    "id": inv_d.get("id"),
                    "number": inv_d.get("number"),
                    "status": inv_d.get("status"),
                    "amount_due": inv_d.get("amount_due") or 0,
                    "amount_paid": inv_d.get("amount_paid") or 0,
                    "currency": inv_d.get("currency") or "usd",
                    "hosted_invoice_url": inv_d.get("hosted_invoice_url"),
                    "created": inv_d.get("created") or 0,
                }
                for inv_d in (as_dict(inv) for inv in invoices.data)
            ]

            credit_notes = stripe.CreditNote.list(
                customer=org.stripe_customer_id, limit=10
            )
            stripe_data["credit_notes"] = [
                {
                    "id": cn_d.get("id"),
                    "invoice": cn_d.get("invoice"),
                    "amount": cn_d.get("amount") or 0,
                    "credit_amount": cn_d.get("credit_amount") or 0,
                    "reason": cn_d.get("reason"),
                    "status": cn_d.get("status"),
                    "memo": cn_d.get("memo"),
                    "created": cn_d.get("created") or 0,
                }
                for cn_d in (as_dict(cn) for cn in credit_notes.data)
            ]
        except stripe.StripeError as exc:
            stripe_data["stripe_error"] = str(exc)

    return {
        "organization": {
            "id": str(org.id),
            "name": org.name,
            "email": org.email,
            "country": org.country,
            "stripe_customer_id": org.stripe_customer_id,
            "stripe_subscription_id": org.stripe_subscription_id,
            "subscription_status": org.subscription_status,
        },
        "local_metrics": {
            "verified_billable_labels": verified_labels,
            "estimated_verified_cents": verified_labels * settings.label_price_cents,
            "blocked_batches_count": blocked_batches,
            "blocked_savings_cents": blocked_savings_cents,
            "issued_credits_cents": rejected_credits_cents,
            "total_saved_cents": blocked_savings_cents + rejected_credits_cents,
            "label_price_cents": settings.label_price_cents,
        },
        "stripe": stripe_data,
        "credit_notes_ledger": [
            {
                "id": str(cn.id),
                "batch_id": str(cn.batch_id),
                "stripe_credit_note_id": cn.stripe_credit_note_id,
                "stripe_invoice_id": cn.stripe_invoice_id,
                "amount_cents": cn.amount_cents,
                "reason": cn.reason,
                "status": cn.status,
                "created_at": cn.created_at.isoformat(),
            }
            for cn in local_credit_notes
        ],
        "recent_webhooks": [
            {
                "id": evt.id,
                "event_type": evt.event_type,
                "summary": evt.summary,
                "processed_at": evt.processed_at.isoformat(),
            }
            for evt in recent_webhooks
        ],
    }
