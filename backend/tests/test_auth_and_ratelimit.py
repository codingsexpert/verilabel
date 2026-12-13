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
