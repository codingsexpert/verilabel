"""One-time helper to create the VeriLabel Sum Meter, Product, and Metered Price in Stripe."""

import stripe

from app.config import settings


def main() -> None:
    if not settings.is_stripe_configured:
        raise SystemExit(
            "Error: Set STRIPE_SECRET_KEY (sk_test_... or rk_test_...) in backend/.env first."
        )

    stripe.api_key = settings.stripe_secret_key.strip()
    event_name = settings.stripe_meter_event_name

    # Reuse existing active meter with the same event_name if present
    existing_meters = stripe.billing.Meter.list(status="active", limit=100)
    meter = next(
        (m for m in existing_meters.data if m.event_name == event_name),
        None,
    )
    if meter is None:
        meter = stripe.billing.Meter.create(
            display_name="Verified AI Data Labels",
            event_name=event_name,
            default_aggregation={"formula": "sum"},
            customer_mapping={
                "type": "by_id",
                "event_payload_key": "stripe_customer_id",
            },
            value_settings={"event_payload_key": "value"},
        )
        print(f"Created Stripe Meter: {meter.id} (event_name={meter.event_name})")
    else:
        print(f"Reusing existing Stripe Meter: {meter.id} (event_name={meter.event_name})")

    product = stripe.Product.create(
        name="VeriLabel Quality-Gated AI Labelling",
        description="USD usage-based billing for QA-verified AI data labels ($0.50/label).",
    )
    price = stripe.Price.create(
        product=product.id,
        currency="usd",
        unit_amount=settings.label_price_cents,
        billing_scheme="per_unit",
        recurring={
            "interval": "month",
            "usage_type": "metered",
            "meter": meter.id,
        },
        nickname="USD $0.50 per verified label",
    )

    print("\nAdd these values to backend/.env:")
    print(f"STRIPE_METER_ID={meter.id}")
    print(f"STRIPE_METERED_PRICE_ID={price.id}")
    print(f"STRIPE_METER_EVENT_NAME={event_name}")


if __name__ == "__main__":
    main()
