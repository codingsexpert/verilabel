from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.db import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_file = tmp_path / "test_storage.db"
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


def test_upload_rejects_invalid_mime_type(client: TestClient) -> None:
    res = client.post(
        "/api/storage/upload",
        files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
    )
    assert res.status_code == 422


def test_upload_image_to_supabase_storage_mocked(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "supabase_secret_key", "sb_secret_test")

    class _Resp:
        def __init__(self, code: int) -> None:
            self.status_code = code

        def raise_for_status(self) -> None:
            if self.status_code >= 400:
                raise RuntimeError("HTTP error")

    monkeypatch.setattr("app.routers.storage.httpx.get", lambda *a, **kw: _Resp(200))
    monkeypatch.setattr("app.routers.storage.httpx.post", lambda *a, **kw: _Resp(200))

    res = client.post(
        "/api/storage/upload",
        files={"file": ("sample.png", b"\x89PNG\r\n\x1a\n", "image/png")},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["bucket"] == "verilabel-media"
    assert body["media_url"].startswith(
        f"{settings.supabase_url.rstrip('/')}/storage/v1/object/public/verilabel-media/tasks/"
    )
