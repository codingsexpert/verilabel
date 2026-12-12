from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_file = tmp_path / "test_dev_api.db"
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


def test_api_key_lifecycle_and_programmatic_batch_create(client: TestClient) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]

    # Create a developer API key
    created = client.post(
        "/api/keys",
        json={"organization_id": org_id, "name": "Training Pipeline Key"},
    )
    assert created.status_code == 201
    raw_key = created.json()["api_key"]
    key_id = created.json()["id"]
    assert raw_key.startswith("vl_live_")

    # List keys never exposes raw secret
    listed = client.get(f"/api/keys?organization_id={org_id}")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert "api_key" not in listed.json()[0]
    assert listed.json()[0]["is_active"] is True

    # Programmatic batch creation using X-API-Key succeeds
    batch_res = client.post(
        "/api/batches",
        headers={"X-API-Key": raw_key},
        json={
            "organization_id": org_id,
            "title": "SDK Automated Batch",
            "data_type": "text_classification",
            "items": [
                {
                    "prompt_text": "Gold sample prompt",
                    "options": ["Good", "Bad"],
                    "is_gold": True,
                    "expected_label": "Good",
                },
                {
                    "prompt_text": "Billable sample prompt",
                    "options": ["Good", "Bad"],
                    "is_gold": False,
                },
            ],
        },
    )
    assert batch_res.status_code == 201

    # Revoking key immediately blocks further X-API-Key calls (401)
    revoked = client.delete(f"/api/keys/{key_id}")
    assert revoked.status_code == 200
    assert revoked.json()["is_active"] is False

    blocked = client.post(
        "/api/batches",
        headers={"X-API-Key": raw_key},
        json={
            "organization_id": org_id,
            "title": "Should Fail",
            "data_type": "text_classification",
            "items": [
                {
                    "prompt_text": "Gold",
                    "options": ["A", "B"],
                    "is_gold": True,
                    "expected_label": "A",
                },
                {"prompt_text": "Task", "options": ["A", "B"], "is_gold": False},
            ],
        },
    )
    assert blocked.status_code == 401


def test_org_webhook_validation(client: TestClient) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]

    bad = client.patch(
        f"/api/orgs/{org_id}/webhook",
        json={"webhook_url": "http://insecure.example.com/hook"},
    )
    assert bad.status_code == 422

    ok = client.patch(
        f"/api/orgs/{org_id}/webhook",
        json={"webhook_url": "https://api.novavoice.ai/webhooks/verilabel"},
    )
    assert ok.status_code == 200
    assert ok.json()["webhook_url"] == "https://api.novavoice.ai/webhooks/verilabel"
