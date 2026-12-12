from collections.abc import Generator
import hashlib
import hmac
import json
from pathlib import Path
import time
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
import stripe

from app.config import settings
from app.db import Base, get_db
from app.main import app


def sign_stripe_payload(payload_bytes: bytes, secret: str) -> str:
    """Create a valid Stripe-Signature header for unit testing construct_event."""
    timestamp = int(time.time())
    signed_payload = f"{timestamp}.{payload_bytes.decode('utf-8')}".encode("utf-8")
    signature = hmac.new(
        secret.encode("utf-8"),
        signed_payload,
        hashlib.sha256,
    ).hexdigest()
    return f"t={timestamp},v1={signature}"


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    db_file = tmp_path / "test_stripe.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_mock_key_123")
    monkeypatch.setattr(settings, "stripe_webhook_secret", "whsec_test_secret_123")
    monkeypatch.setattr(settings, "stripe_metered_price_id", "price_test_metered")
    monkeypatch.setattr(settings, "stripe_meter_id", "mtr_test_123")

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_checkout_creation_and_idempotent_webhooks(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]

    mock_customer = MagicMock(return_value=SimpleNamespace(id="cus_test_001"))
    mock_session = MagicMock(
        return_value=SimpleNamespace(
            id="cs_test_001",
            url="https://checkout.stripe.com/c/pay/cs_test_001",
        )
    )
    monkeypatch.setattr(stripe.Customer, "create", mock_customer)
    monkeypatch.setattr(stripe.checkout.Session, "create", mock_session)

    res = client.post("/api/stripe/checkout", json={"organization_id": org_id})
    assert res.status_code == 200
    assert res.json()["session_id"] == "cs_test_001"
    assert mock_customer.call_count == 1
    assert mock_session.call_args.kwargs["mode"] == "subscription"
    assert mock_session.call_args.kwargs["line_items"] == [
        {"price": "price_test_metered"}
    ]

    # Missing signature rejected
    bad_sig_res = client.post("/api/webhooks/stripe", content=b"{}")
    assert bad_sig_res.status_code == 400

    # Valid checkout.session.completed activates subscription
    event_payload = json.dumps(
        {
            "id": "evt_checkout_001",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": "cs_test_001",
                    "customer": "cus_test_001",
                    "subscription": "sub_test_001",
                    "metadata": {"org_id": org_id},
                }
            },
        }
    ).encode("utf-8")
    sig_header = sign_stripe_payload(event_payload, settings.stripe_webhook_secret)

    wh_res1 = client.post(
        "/api/webhooks/stripe",
        content=event_payload,
        headers={"stripe-signature": sig_header},
    )
    assert wh_res1.status_code == 200
    assert wh_res1.json()["duplicate"] is False

    org = client.get(f"/api/orgs/{org_id}").json()
    assert org["subscription_status"] == "active"
    assert org["stripe_subscription_id"] == "sub_test_001"

    # Duplicate event delivery is safely ignored
    wh_res2 = client.post(
        "/api/webhooks/stripe",
        content=event_payload,
        headers={"stripe-signature": sig_header},
    )
    assert wh_res2.status_code == 200
    assert wh_res2.json()["duplicate"] is True

    # Payment failure webhook visibly updates org status to past_due
    fail_payload = json.dumps(
        {
            "id": "evt_inv_fail_001",
            "type": "invoice.payment_failed",
            "data": {"object": {"id": "in_fail_1", "customer": "cus_test_001"}},
        }
    ).encode("utf-8")
    fail_sig = sign_stripe_payload(fail_payload, settings.stripe_webhook_secret)
    fail_res = client.post(
        "/api/webhooks/stripe",
        content=fail_payload,
        headers={"stripe-signature": fail_sig},
    )
    assert fail_res.status_code == 200
    assert client.get(f"/api/orgs/{org_id}").json()["subscription_status"] == "past_due"


def test_meter_event_and_credit_note_flows_with_stripe_mocks(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]
    batches = client.get(f"/api/batches?organization_id={org_id}").json()
    fail_batch_id = batches[0]["id"]
    pass_batch_id = batches[1]["id"]

    monkeypatch.setattr(
        stripe.Customer,
        "create",
        MagicMock(return_value=SimpleNamespace(id="cus_test_002")),
    )
    mock_meter = MagicMock(return_value=SimpleNamespace(id="me_123"))
    monkeypatch.setattr(stripe.billing.MeterEvent, "create", mock_meter)

    # 1. Failing batch must NOT trigger any Stripe meter event
    fail_detail = client.get(f"/api/batches/{fail_batch_id}?view=client").json()
    wrong_labels = [
        {
            "task_item_id": item["id"],
            "submitted_label": (
                next(o for o in item["options"] if o != item["expected_label"])
                if item["is_gold"]
                else item["options"][0]
            ),
        }
        for item in fail_detail["task_items"]
    ]
    res_fail = client.post(
        f"/api/batches/{fail_batch_id}/submit", json={"labels": wrong_labels}
    )
    assert res_fail.status_code == 200
    assert res_fail.json()["billing_blocked"] is True
    assert mock_meter.call_count == 0

    # 2. Passing batch triggers exactly one idempotent Stripe Meter Event
    pass_detail = client.get(f"/api/batches/{pass_batch_id}?view=client").json()
    non_gold_count = sum(1 for i in pass_detail["task_items"] if not i["is_gold"])
    good_labels = [
        {
            "task_item_id": item["id"],
            "submitted_label": (
                item["expected_label"] if item["is_gold"] else item["options"][0]
            ),
        }
        for item in pass_detail["task_items"]
    ]
    res_pass = client.post(
        f"/api/batches/{pass_batch_id}/submit", json={"labels": good_labels}
    )
    assert res_pass.status_code == 200
    assert mock_meter.call_count == 1
    assert mock_meter.call_args.kwargs["payload"] == {
        "stripe_customer_id": "cus_test_002",
        "value": str(non_gold_count),
    }
    assert mock_meter.call_args.kwargs["identifier"] == f"batch_{pass_batch_id}_verified"

    # 3. Finalize demo invoice and reject batch -> issues real CreditNote on paid invoice
    monkeypatch.setattr(
        stripe.Invoice,
        "create",
        MagicMock(return_value=SimpleNamespace(id="in_test_002")),
    )
    monkeypatch.setattr(
        stripe.InvoiceItem,
        "create",
        MagicMock(return_value=SimpleNamespace(id="ii_test_002")),
    )
    finalized_inv = SimpleNamespace(
        id="in_test_002",
        status="paid",
        amount_due=non_gold_count * 50,
        amount_paid=non_gold_count * 50,
        hosted_invoice_url="https://invoice.stripe.com/i/test",
    )
    monkeypatch.setattr(
        stripe.Invoice, "finalize_invoice", MagicMock(return_value=finalized_inv)
    )
    monkeypatch.setattr(stripe.Invoice, "pay", MagicMock(return_value=finalized_inv))

    inv_res = client.post(
        "/api/stripe/finalize-demo-invoice", json={"organization_id": org_id}
    )
    assert inv_res.status_code == 200
    assert inv_res.json()["invoice_id"] == "in_test_002"

    monkeypatch.setattr(
        stripe.Invoice, "retrieve", MagicMock(return_value=finalized_inv)
    )
    mock_cn = MagicMock(return_value=SimpleNamespace(id="cn_test_002"))
    monkeypatch.setattr(stripe.CreditNote, "create", mock_cn)

    reject_res = client.post(
        f"/api/batches/{pass_batch_id}/reject",
        json={"reason": "Client audit detected annotation drift"},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["credit_note"]["stripe_credit_note_id"] == "cn_test_002"
    assert mock_cn.call_args.kwargs["invoice"] == "in_test_002"
    assert mock_cn.call_args.kwargs["credit_amount"] == non_gold_count * 50


def test_sync_session_balance_credit_fallback_and_billing_summary(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]
    batches = client.get(f"/api/batches?organization_id={org_id}").json()
    batch_id = batches[0]["id"]

    # Sync Checkout Session using a real StripeObject instance
    session_obj = stripe.checkout.Session.construct_from(
        {
            "id": "cs_sync_001",
            "status": "complete",
            "customer": "cus_sync_001",
            "subscription": "sub_sync_001",
            "metadata": {"org_id": org_id},
        },
        key=settings.stripe_secret_key,
    )
    monkeypatch.setattr(
        stripe.checkout.Session, "retrieve", MagicMock(return_value=session_obj)
    )

    sync_res = client.post(
        "/api/stripe/sync-session", json={"session_id": "cs_sync_001"}
    )
    assert sync_res.status_code == 200
    assert sync_res.json()["subscription_status"] == "active"

    # Submit passing batch, then reject BEFORE finalizing invoice -> balance transaction credit
    monkeypatch.setattr(
        stripe.billing.MeterEvent, "create", MagicMock(return_value=SimpleNamespace(id="me_sync"))
    )
    detail = client.get(f"/api/batches/{batch_id}?view=client").json()
    non_gold_count = sum(1 for i in detail["task_items"] if not i["is_gold"])
    good_labels = [
        {
            "task_item_id": i["id"],
            "submitted_label": i["expected_label"] if i["is_gold"] else i["options"][0],
        }
        for i in detail["task_items"]
    ]
    assert client.post(f"/api/batches/{batch_id}/submit", json={"labels": good_labels}).status_code == 200

    mock_bal_txn = MagicMock(return_value=SimpleNamespace(id="cbtxn_test_001"))
    monkeypatch.setattr(stripe.Customer, "create_balance_transaction", mock_bal_txn)

    reject_res = client.post(
        f"/api/batches/{batch_id}/reject",
        json={"reason": "Rejected before cycle close"},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["credit_note"]["stripe_credit_note_id"] == "cbtxn_test_001"
    assert mock_bal_txn.call_args.kwargs["amount"] == -(non_gold_count * 50)

    # Billing summary safely reads StripeObject attributes
    cust_obj = stripe.Customer.construct_from(
        {"id": "cus_sync_001", "balance": -(non_gold_count * 50)},
        key=settings.stripe_secret_key,
    )
    monkeypatch.setattr(stripe.Customer, "retrieve", MagicMock(return_value=cust_obj))
    monkeypatch.setattr(
        stripe.billing.Meter,
        "list_event_summaries",
        MagicMock(return_value=SimpleNamespace(data=[{"aggregated_value": non_gold_count}])),
    )
    monkeypatch.setattr(
        stripe.Invoice,
        "create_preview",
        MagicMock(
            return_value=stripe.Invoice.construct_from(
                {"amount_due": 0, "subtotal": 200, "total": 0, "currency": "usd"},
                key=settings.stripe_secret_key,
            )
        ),
    )
    monkeypatch.setattr(
        stripe.Invoice, "list", MagicMock(return_value=SimpleNamespace(data=[]))
    )
    cn_obj = stripe.CreditNote.construct_from(
        {
            "id": "cn_summary_1",
            "invoice": "in_summary_1",
            "amount": 200,
            "reason": "product_unsatisfactory",
            "status": "issued",
            "memo": "Test without credit_amount field",
            "created": 1700000000,
        },
        key=settings.stripe_secret_key,
    )
    monkeypatch.setattr(
        stripe.CreditNote, "list", MagicMock(return_value=SimpleNamespace(data=[cn_obj]))
    )

    summary_res = client.get(f"/api/stripe/billing-summary?organization_id={org_id}")
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["stripe"]["connected"] is True
    assert summary["stripe"]["meter_reported_units"] == float(non_gold_count)
    assert summary["stripe"]["customer_balance_cents"] == -(non_gold_count * 50)
    assert summary["stripe"]["upcoming_invoice"]["currency"] == "usd"
    assert summary["stripe"]["credit_notes"][0]["id"] == "cn_summary_1"
    assert summary["stripe"]["credit_notes"][0]["credit_amount"] == 0

