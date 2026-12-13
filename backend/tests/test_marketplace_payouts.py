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
    db_file = tmp_path / "test_payouts.db"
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


def test_marketplace_payout_split_settle_and_reversal(client: TestClient) -> None:
    seed = client.post("/api/demo/seed").json()
    org_id = seed["organization_id"]
    batches = client.get(f"/api/batches?organization_id={org_id}").json()
    pending = [b for b in batches if b["status"] == "pending"]
    pass_batch = pending[0]
    fail_batch = pending[1]

    # 1. Failing batch produces $0.00 annotator payout
    fail_detail = client.get(f"/api/batches/{fail_batch['id']}?view=client").json()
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
        f"/api/batches/{fail_batch['id']}/submit", json={"labels": wrong_labels}
    )
    assert res_fail.status_code == 200
    assert res_fail.json()["qa_passed"] is False

    summary_after_fail = client.get("/api/payouts/summary").json()
    assert summary_after_fail["total_earned_cents"] == 0

    # 2. Passing batch creates $0.30/label annotator payout + $0.20/label margin (40%)
    pass_detail = client.get(f"/api/batches/{pass_batch['id']}?view=client").json()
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
        f"/api/batches/{pass_batch['id']}/submit", json={"labels": good_labels}
    )
    assert res_pass.status_code == 200
    billable = res_pass.json()["billable_count"]

    summary = client.get("/api/payouts/summary").json()
    assert summary["verified_labels_count"] == billable
    assert summary["total_earned_cents"] == billable * 30
    assert summary["platform_margin_cents"] == billable * 20
    payout_id = summary["payouts"][0]["id"]

    # 3. Settle payout transitions status to 'paid'
    settled = client.post(f"/api/payouts/{payout_id}/settle")
    assert settled.status_code == 200
    assert settled.json()["status"] == "paid"
    assert settled.json()["stripe_transfer_id"].startswith("tr_sandbox_")

    # 4. Client rejection reverses the payout
    rej = client.post(
        f"/api/batches/{pass_batch['id']}/reject",
        json={"reason": "Quality audit failed"},
    )
    assert rej.status_code == 200
    summary_after_rej = client.get("/api/payouts/summary").json()
    assert summary_after_rej["total_earned_cents"] == 0
    assert summary_after_rej["payouts"][0]["status"] == "reversed_on_reject"
