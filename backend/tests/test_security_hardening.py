from collections.abc import Generator
import hashlib
import hmac
import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.db import Base, get_db
from app.main import app
from app.models import Organization
from app.routers.batches import _csv_safe
from app.services.webhook_dispatch import dispatch_client_webhook, is_safe_webhook_url


@pytest.fixture()
def test_env(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    db_file = tmp_path / "test_security.db"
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

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client, TestingSessionLocal
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_webhook_ssrf_guard_blocks_internal_and_non_https_urls() -> None:
    assert is_safe_webhook_url(None) is False
    assert is_safe_webhook_url("") is False
    assert is_safe_webhook_url("http://example.com/hook") is False
    assert is_safe_webhook_url("https://localhost/hook") is False
    assert is_safe_webhook_url("https://127.0.0.1:8000/hook") is False
    assert is_safe_webhook_url("https://169.254.169.254/latest/meta-data") is False
    assert is_safe_webhook_url("https://10.0.0.1/internal") is False
    assert is_safe_webhook_url("https://printer.local/hook") is False
    assert is_safe_webhook_url("https://hooks.example.com/verilabel") is True


def test_webhook_dispatch_uses_dedicated_secret_and_disables_redirects(
    monkeypatch,
) -> None:
    captured: dict[str, object] = {}

    def fake_post(url: str, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        resp = MagicMock()
        resp.status_code = 200
        return resp

    monkeypatch.setattr(settings, "outbound_webhook_secret", "wh_out_test_secret_123")
    monkeypatch.setattr("app.services.webhook_dispatch.httpx.post", fake_post)

    ok = dispatch_client_webhook(
        webhook_url="https://hooks.example.com/verilabel",
        event_type="batch.verified",
        payload={"batch_id": "abc-123"},
    )
    assert ok is True
    kwargs = captured["kwargs"]
    assert isinstance(kwargs, dict)
    assert kwargs["follow_redirects"] is False

    headers = kwargs["headers"]
    body = kwargs["content"]
    assert headers["X-VeriLabel-Event"] == "batch.verified"
    ts = headers["X-VeriLabel-Timestamp"]
    expected = hmac.new(
        b"wh_out_test_secret_123",
        f"{ts}.{body}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    assert headers["X-VeriLabel-Signature"] == f"t={ts},sha256={expected}"
    parsed = json.loads(body)
    assert parsed["event"] == "batch.verified"
    assert parsed["data"] == {"batch_id": "abc-123"}


def test_csv_formula_injection_neutralized() -> None:
    assert _csv_safe("=SUM(A1:A2)") == "'=SUM(A1:A2)"
    assert _csv_safe("+cmd|' /C calc'!A0") == "'+cmd|' /C calc'!A0"
    assert _csv_safe("-2+3") == "'-2+3"
    assert _csv_safe("@mention") == "'@mention"
    assert _csv_safe("normal text") == "normal text"
    assert _csv_safe(None) == ""


def test_security_and_timing_headers_attached(
    test_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = test_env
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert resp.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert resp.headers.get("X-Request-ID")
    assert resp.headers.get("X-Response-Time-Ms")


def test_cross_tenant_client_isolation_on_batch_endpoints(
    test_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = test_env
    with SessionLocal() as db:
        org_a = Organization(name="Org Alpha", email="alpha@example.com", country="US")
        org_b = Organization(name="Org Beta", email="beta@example.com", country="US")
        db.add_all([org_a, org_b])
        db.commit()
        org_a_id = str(org_a.id)
        org_b_id = str(org_b.id)

    create_resp = client.post(
        "/api/batches",
        json={
            "organization_id": org_a_id,
            "title": "Org A Private Batch",
            "data_type": "text_classification",
            "items": [
                {
                    "prompt_text": "gold prompt",
                    "options": ["Pos", "Neg"],
                    "is_gold": True,
                    "expected_label": "Pos",
                },
                {
                    "prompt_text": "regular prompt",
                    "options": ["Pos", "Neg"],
                    "is_gold": False,
                },
            ],
        },
    )
    assert create_resp.status_code == 201
    batch_id = create_resp.json()["id"]

    login_b = client.post(
        "/api/auth/dev-login",
        json={
            "email": "beta-user@example.com",
            "role": "client",
            "organization_id": org_b_id,
        },
    )
    assert login_b.status_code == 200
    headers_b = {"Authorization": f"Bearer {login_b.json()['access_token']}"}

    assert client.get(f"/api/batches/{batch_id}?view=client", headers=headers_b).status_code == 403
    assert client.get(f"/api/batches/{batch_id}/export?format=json", headers=headers_b).status_code == 403
    assert (
        client.post(
            f"/api/batches/{batch_id}/reject",
            json={"reason": "cross tenant attempt"},
            headers=headers_b,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/batches",
            json={
                "organization_id": org_a_id,
                "title": "Sneaky Batch",
                "data_type": "text_classification",
                "items": [
                    {
                        "prompt_text": "gold",
                        "options": ["A", "B"],
                        "is_gold": True,
                        "expected_label": "A",
                    },
                    {
                        "prompt_text": "regular",
                        "options": ["A", "B"],
                        "is_gold": False,
                    },
                ],
            },
            headers=headers_b,
        ).status_code
        == 403
    )
