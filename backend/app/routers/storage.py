"""Supabase Storage media upload endpoint for image classification batches."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
import httpx

from app.auth import AuthContext, enforce_rate_limit, require_client_role
from app.config import settings

router = APIRouter(prefix="/api/storage", tags=["storage"])

_ALLOWED_IMAGE_TYPES = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}
_MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
_BUCKET_NAME = "verilabel-media"


def _ensure_bucket_exists(api_key: str) -> None:
    """Create the public media bucket in Supabase Storage if it does not exist yet."""
    base = settings.supabase_url.rstrip("/")
    headers = {"Authorization": f"Bearer {api_key}", "apikey": api_key}
    check = httpx.get(f"{base}/storage/v1/bucket/{_BUCKET_NAME}", headers=headers, timeout=5.0)
    if check.status_code == 200:
        return
    httpx.post(
        f"{base}/storage/v1/bucket",
        headers={**headers, "Content-Type": "application/json"},
        json={"id": _BUCKET_NAME, "name": _BUCKET_NAME, "public": True},
        timeout=5.0,
    )


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_task_image(
    file: UploadFile = File(...),
    _: AuthContext | None = Depends(require_client_role),
    __: None = Depends(enforce_rate_limit("storage_upload", 30, 60)),
) -> dict[str, str]:
    """Upload a task image to Supabase Storage and return its public HTTPS URL."""
    content_type = (file.content_type or "").lower().split(";")[0].strip()
    ext = _ALLOWED_IMAGE_TYPES.get(content_type)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Unsupported image type. Upload PNG, JPG, or WEBP (SVG blocked for security).",
        )

    data = await file.read(_MAX_UPLOAD_BYTES + 1)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded file is empty.",
        )
    if len(data) > _MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Image exceeds 5 MB upload limit.",
        )

    api_key = settings.supabase_api_key
    if not settings.supabase_url or not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Storage is not configured.",
        )

    object_path = f"tasks/{uuid.uuid4().hex}.{ext}"
    base = settings.supabase_url.rstrip("/")

    try:
        _ensure_bucket_exists(api_key)
        upload_resp = httpx.post(
            f"{base}/storage/v1/object/{_BUCKET_NAME}/{object_path}",
            headers={
                "Authorization": f"Bearer {api_key}",
                "apikey": api_key,
                "Content-Type": content_type,
                "x-upsert": "true",
            },
            content=data,
            timeout=15.0,
        )
        upload_resp.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase Storage upload failed: {exc}",
        ) from exc

    public_url = f"{base}/storage/v1/object/public/{_BUCKET_NAME}/{object_path}"
    return {"media_url": public_url, "bucket": _BUCKET_NAME, "path": object_path}
