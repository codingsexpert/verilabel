from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, get_db
from app.main import app
from app.models import AnnotatorPayout, Batch, Organization


@pytest.fixture()
def audit_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    db_file = tmp_path / "test_audit.db"
    engine = create_engine(
        f"sqlite:///{db_file}", connect_args={"check_same_thread": False}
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
    with TestClient(app) as client:
        yield client, TestingSessionLocal
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_api_key_and_webhook_bola_blocked(
    audit_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = audit_env
    with SessionLocal() as db:
        org_a = Organization(name="Alpha AI", email="alpha@audit.test", country="US")
        org_b = Organization(name="Beta AI", email="beta@audit.test", country="US")
        db.add_all([org_a, org_b])
        db.commit()
        org_a_id, org_b_id = str(org_a.id), str(org_b.id)

    # Create a key for Org A
    created = client.post(
        "/api/keys", json={"organization_id": org_a_id, "name": "Prod Key"}
    )
    assert created.status_code == 201
    key_id = created.json()["id"]

    # Auth as Org B client
    tok_b = client.post(
        "/api/auth/dev-login",
        json={"email": "b@audit.test", "role": "client", "organization_id": org_b_id},
    ).json()["access_token"]
    hb = {"Authorization": f"Bearer {tok_b}"}

    assert client.get(f"/api/keys?organization_id={org_a_id}", headers=hb).status_code == 403
    assert (
        client.post(
            "/api/keys",
            json={"organization_id": org_a_id, "name": "Stolen"},
            headers=hb,
        ).status_code
        == 403
    )
    assert client.delete(f"/api/keys/{key_id}", headers=hb).status_code == 403
    assert (
        client.patch(
            f"/api/orgs/{org_a_id}/webhook",
            json={"webhook_url": "https://evil.example.com/hook"},
            headers=hb,
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/orgs/{org_a_id}/webhook/test", headers=hb).status_code == 403
    )


def test_webhook_rejects_ssrf_targets(
    audit_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = audit_env
    with SessionLocal() as db:
        org = Organization(name="SSRF Test", email="ssrf@audit.test", country="US")
        db.add(org)
        db.commit()
        org_id = str(org.id)

    for bad_url in [
        "https://127.0.0.1/hook",
        "https://localhost/hook",
        "https://169.254.169.254/latest/meta-data",
        "https://10.0.0.5/internal",
        "http://hooks.example.com/hook",
    ]:
        resp = client.patch(
            f"/api/orgs/{org_id}/webhook", json={"webhook_url": bad_url}
        )
        assert resp.status_code == 422, f"Expected 422 for {bad_url}"


def test_storage_blocks_svg_xss(
    audit_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = audit_env
    svg = b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"
    resp = client.post(
        "/api/storage/upload",
        files={"file": ("evil.svg", svg, "image/svg+xml")},
    )
    assert resp.status_code == 422


def test_payout_pii_masked_and_annotator_cannot_settle(
    audit_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = audit_env
    with SessionLocal() as db:
        org = Organization(name="Pay AI", email="pay@audit.test", country="US")
        db.add(org)
        db.flush()
        batch = Batch(
            organization_id=org.id,
            title="Verified Batch",
            status="verified_billed",
            total_items=10,
            gold_items_count=2,
            gold_passed_count=2,
            billable_count=8,
        )
        db.add(batch)
        db.flush()
        payout = AnnotatorPayout(
            batch_id=batch.id,
            annotator_identity="secret.person@gmail.com",
            verified_labels_count=8,
            gross_client_cents=400,
            annotator_cents=240,
            platform_margin_cents=160,
            gold_accuracy_pct=100,
            status="pending_payout",
        )
        db.add(payout)
        db.commit()
        payout_id = str(payout.id)

    summary = client.get("/api/payouts/summary").json()
    assert summary["payouts"][0]["annotator_identity"] == "se***@gmail.com"

    tok_ann = client.post(
        "/api/auth/dev-login",
        json={"email": "secret.person@gmail.com", "role": "annotator"},
    ).json()["access_token"]
    resp = client.post(
        f"/api/payouts/{payout_id}/settle",
        headers={"Authorization": f"Bearer {tok_ann}"},
    )
    assert resp.status_code == 403
