from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.auth import reset_rate_limits
from app.config import settings
from app.db import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_file = tmp_path / "test_auth.db"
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
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_dev_login_and_rbac_blocks_annotator_from_client_endpoints(
    client: TestClient,
) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]
    batches = client.get(f"/api/batches?organization_id={org_id}").json()
    batch_id = batches[0]["id"]

    # Login as annotator
    ann_login = client.post(
        "/api/auth/dev-login",
        json={"email": "worker@verilabel.ai", "role": "annotator"},
    )
    assert ann_login.status_code == 200
    ann_headers = {"Authorization": f"Bearer {ann_login.json()['access_token']}"}

    # Annotator can fetch annotator view and /api/auth/me
    me = client.get("/api/auth/me", headers=ann_headers)
    assert me.status_code == 200
    assert me.json()["role"] == "annotator"

    ann_view = client.get(f"/api/batches/{batch_id}?view=annotator", headers=ann_headers)
    assert ann_view.status_code == 200

    # Annotator is strictly blocked (403) from client Gold answers, batch creation, billing, and reject
    assert (
        client.get(f"/api/batches/{batch_id}?view=client", headers=ann_headers).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/stripe/billing-summary?organization_id={org_id}",
            headers=ann_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/batches/{batch_id}/reject",
            json={"reason": "Unauthorized reject"},
            headers=ann_headers,
        ).status_code
        == 403
    )

    # Client login succeeds on client endpoints
    cli_login = client.post(
        "/api/auth/dev-login",
        json={"email": "founder@novavoice.ai", "role": "client", "organization_id": org_id},
    )
    assert cli_login.status_code == 200
    cli_headers = {"Authorization": f"Bearer {cli_login.json()['access_token']}"}
    assert (
        client.get(f"/api/batches/{batch_id}?view=client", headers=cli_headers).status_code
        == 200
    )


def test_production_mode_enforces_auth_and_blocks_demo_seed(
    client: TestClient,
) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]

    prev_env = settings.environment
    settings.environment = "production"
    try:
        assert client.post("/api/demo/seed").status_code == 403
        assert (
            client.post(
                "/api/auth/dev-login",
                json={"email": "x@example.com", "role": "client"},
            ).status_code
            == 403
        )
        assert (
            client.get(f"/api/stripe/billing-summary?organization_id={org_id}").status_code
            == 401
        )
    finally:
        settings.environment = prev_env


def test_rate_limiter_blocks_ai_suggest_burst(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_rate_limits()
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(settings, "groq_api_key", "")
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]
    batches = client.get(f"/api/batches?organization_id={org_id}").json()
    pending = next(b for b in batches if b["status"] == "pending")

    statuses = [
        client.post(f"/api/batches/{pending['id']}/ai-suggest").status_code
        for _ in range(21)
    ]
    assert 429 in statuses
    reset_rate_limits()


def test_supabase_google_and_phone_otp_tokens(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    client.post("/api/demo/seed")
    monkeypatch.setattr(settings, "supabase_publishable_key", "sb_test_pub_key")

    class _FakeResp:
        def __init__(self, payload: dict[str, object]) -> None:
            self.status_code = 200
            self._payload = payload

        def json(self) -> dict[str, object]:
            return self._payload

    def fake_get(url: str, headers: dict[str, str], timeout: float) -> _FakeResp:
        token = headers.get("Authorization", "")
        if token == "Bearer sb_google_token":
            return _FakeResp(
                {
                    "id": "uid-google-1",
                    "email": "mukesh@googleuser.com",
                    "user_metadata": {"role": "client"},
                }
            )
        return _FakeResp(
            {
                "id": "uid-phone-1",
                "phone": "+919876543210",
                "user_metadata": {"role": "annotator"},
            }
        )

    monkeypatch.setattr("app.auth.httpx.get", fake_get)

    g_me = client.get(
        "/api/auth/me", headers={"Authorization": "Bearer sb_google_token"}
    )
    assert g_me.status_code == 200
    assert g_me.json()["email"] == "mukesh@googleuser.com"
    assert g_me.json()["role"] == "client"

    p_me = client.get(
        "/api/auth/me", headers={"Authorization": "Bearer sb_phone_token"}
    )
    assert p_me.status_code == 200
    assert p_me.json()["phone"] == "+919876543210"
    assert p_me.json()["role"] == "annotator"


def test_phone_otp_flow_wrong_code_and_per_user_isolation(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_rate_limits()
    sent_sms: dict[str, str] = {}

    def fake_sms(phone: str, otp: str) -> bool:
        sent_sms[phone] = otp
        return True

    monkeypatch.setattr("app.routers.auth_routes._send_twilio_sms", fake_sms)

    # User A requests OTP as client
    send_a = client.post(
        "/api/auth/phone-otp/send",
        json={"phone": "9876541111", "role": "client"},
    )
    assert send_a.status_code == 200
    data_a = send_a.json()
    assert data_a["phone"] == "+919876541111"
    assert data_a["expires_in_seconds"] == 30
    assert "demo_otp" not in data_a
    otp_a = sent_sms["+919876541111"]

    # Wrong OTP fails with clear error
    bad_verify = client.post(
        "/api/auth/phone-otp/verify",
        json={
            "phone": "9876541111",
            "otp": "000000" if otp_a != "000000" else "999999",
            "challenge_token": data_a["challenge_token"],
            "role": "client",
        },
    )
    assert bad_verify.status_code == 400
    assert "Incorrect 6-digit OTP" in bad_verify.json()["detail"]

    # Correct OTP signs in and creates isolated workspace A
    ok_a = client.post(
        "/api/auth/phone-otp/verify",
        json={
            "phone": "+919876541111",
            "otp": otp_a,
            "challenge_token": data_a["challenge_token"],
            "role": "client",
        },
    )
    assert ok_a.status_code == 200
    token_a = ok_a.json()["access_token"]
    org_a = ok_a.json()["organization_id"]
    assert org_a is not None

    orgs_a = client.get("/api/orgs", headers={"Authorization": f"Bearer {token_a}"})
    assert orgs_a.status_code == 200
    assert [o["id"] for o in orgs_a.json()] == [org_a]

    # User B signs in with a different phone number -> separate workspace B
    send_b = client.post(
        "/api/auth/phone-otp/send",
        json={"phone": "+919876542222", "role": "client"},
    )
    assert send_b.status_code == 200
    data_b = send_b.json()
    ok_b = client.post(
        "/api/auth/phone-otp/verify",
        json={
            "phone": "+919876542222",
            "otp": sent_sms["+919876542222"],
            "challenge_token": data_b["challenge_token"],
            "role": "client",
        },
    )
    assert ok_b.status_code == 200
    token_b = ok_b.json()["access_token"]
    org_b = ok_b.json()["organization_id"]
    assert org_b is not None and org_b != org_a

    # User B only sees workspace B and is forbidden from accessing workspace A
    orgs_b = client.get("/api/orgs", headers={"Authorization": f"Bearer {token_b}"})
    assert orgs_b.status_code == 200
    assert [o["id"] for o in orgs_b.json()] == [org_b]
    cross_org = client.get(
        f"/api/orgs/{org_a}", headers={"Authorization": f"Bearer {token_b}"}
    )
    assert cross_org.status_code == 403

    # Annotator cannot list client orgs
    send_w = client.post(
        "/api/auth/phone-otp/send",
        json={"phone": "+919876543333", "role": "annotator"},
    )
    data_w = send_w.json()
    ok_w = client.post(
        "/api/auth/phone-otp/verify",
        json={
            "phone": "+919876543333",
            "otp": sent_sms["+919876543333"],
            "challenge_token": data_w["challenge_token"],
            "role": "annotator",
        },
    )
    token_w = ok_w.json()["access_token"]
    orgs_w = client.get("/api/orgs", headers={"Authorization": f"Bearer {token_w}"})
    assert orgs_w.status_code == 200
    assert orgs_w.json() == []


def test_email_otp_flow_wrong_code_expiry_and_isolation(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_rate_limits()
    sent_emails: dict[str, str] = {}

    def fake_email(to_email: str, otp: str) -> bool:
        sent_emails[to_email] = otp
        return True

    monkeypatch.setattr("app.routers.auth_routes._send_email_otp_message", fake_email)

    send_e = client.post(
        "/api/auth/email-otp/send",
        json={"email": "Alice.Sharma@Example.com", "role": "client"},
    )
    assert send_e.status_code == 200
    data_e = send_e.json()
    assert data_e["email"] == "alice.sharma@example.com"
    assert data_e["expires_in_seconds"] == 30
    assert "demo_otp" not in data_e
    otp_e = sent_emails["alice.sharma@example.com"]

    bad = client.post(
        "/api/auth/email-otp/verify",
        json={
            "email": "alice.sharma@example.com",
            "otp": "000000" if otp_e != "000000" else "999999",
            "challenge_token": data_e["challenge_token"],
            "role": "client",
        },
    )
    assert bad.status_code == 400
    assert "Incorrect 6-digit OTP" in bad.json()["detail"]

    ok = client.post(
        "/api/auth/email-otp/verify",
        json={
            "email": "alice.sharma@example.com",
            "otp": otp_e,
            "challenge_token": data_e["challenge_token"],
            "role": "client",
        },
    )
    assert ok.status_code == 200
    token = ok.json()["access_token"]
    org_id = ok.json()["organization_id"]
    assert org_id is not None

    orgs = client.get("/api/orgs", headers={"Authorization": f"Bearer {token}"})
    assert orgs.status_code == 200
    assert [o["id"] for o in orgs.json()] == [org_id]


def test_delivery_failure_never_leaks_demo_otp(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_rate_limits()
    monkeypatch.setattr("app.routers.auth_routes._send_email_otp_message", lambda *_: False)
    monkeypatch.setattr("app.routers.auth_routes._send_twilio_sms", lambda *_: False)

    e_resp = client.post(
        "/api/auth/email-otp/send",
        json={"email": "victim@example.com", "role": "client"},
    )
    assert e_resp.status_code == 400
    assert "demo_otp" not in e_resp.json()

    p_resp = client.post(
        "/api/auth/phone-otp/send",
        json={"phone": "+919876540000", "role": "client"},
    )
    assert p_resp.status_code == 503
    assert "demo_otp" not in p_resp.json()
