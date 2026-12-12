"""Signed outbound webhook dispatcher for B2B client pipelines."""

from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any

import httpx

from app.config import settings


def dispatch_client_webhook(
    *,
    webhook_url: str | None,
    event_type: str,
    payload: dict[str, Any],
) -> bool:
    """Send an HMAC-SHA256 signed JSON webhook to a client's configured HTTPS endpoint."""
    if not webhook_url or not webhook_url.strip().startswith("https://"):
        return False

    body = json.dumps({"event": event_type, "data": payload}, separators=(",", ":"))
    signature = hmac.new(
        settings.auth_jwt_secret.encode("utf-8"),
        body.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    try:
        resp = httpx.post(
            webhook_url.strip(),
            content=body,
            headers={
                "Content-Type": "application/json",
                "X-VeriLabel-Signature": f"sha256={signature}",
            },
            timeout=3.0,
        )
        return 200 <= resp.status_code < 300
    except Exception:
        return False
