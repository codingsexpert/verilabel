"""Signed outbound webhook dispatcher for B2B client pipelines."""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import socket
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from app.config import settings


def is_safe_webhook_url(webhook_url: str | None) -> bool:
    """Validate that an outbound webhook URL is HTTPS and not targeting internal/private IPs."""
    if not webhook_url:
        return False
    raw = webhook_url.strip()
    parsed = urlparse(raw)
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        return False
    host = parsed.hostname.lower().strip("[]")
    if host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or host.endswith(".local"):
        return False
    try:
        # Block literal private, loopback, link-local, multicast, or reserved IPs
        ip = ipaddress.ip_address(host)
        if not ip.is_global:
            return False
    except ValueError:
        # Domain name: verify resolved addresses are public if resolvable
        try:
            infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
            for info in infos:
                addr = ipaddress.ip_address(info[4][0])
                if not addr.is_global:
                    return False
        except socket.gaierror:
            # Allow unresolved hostnames only in non-production environments (e.g. unit tests)
            return not settings.is_production
    return True


def _signing_secret() -> bytes:
    """Return dedicated outbound webhook HMAC secret, falling back to JWT secret if unset."""
    secret = settings.outbound_webhook_secret.strip() or settings.auth_jwt_secret
    return secret.encode("utf-8")


def dispatch_client_webhook(
    *,
    webhook_url: str | None,
    event_type: str,
    payload: dict[str, Any],
) -> bool:
    """Send an HMAC-SHA256 signed JSON webhook to a validated HTTPS client endpoint."""
    if not is_safe_webhook_url(webhook_url):
        return False

    timestamp = str(int(time.time()))
    body = json.dumps(
        {"event": event_type, "timestamp": int(timestamp), "data": payload},
        separators=(",", ":"),
    )
    signed_content = f"{timestamp}.{body}".encode("utf-8")
    signature = hmac.new(
        _signing_secret(),
        signed_content,
        hashlib.sha256,
    ).hexdigest()

    try:
        resp = httpx.post(
            webhook_url.strip(),  # type: ignore[union-attr]
            content=body,
            headers={
                "Content-Type": "application/json",
                "X-VeriLabel-Event": event_type,
                "X-VeriLabel-Timestamp": timestamp,
                "X-VeriLabel-Signature": f"t={timestamp},sha256={signature}",
            },
            timeout=3.0,
            follow_redirects=False,
        )
        return 200 <= resp.status_code < 300
    except Exception:
        return False
