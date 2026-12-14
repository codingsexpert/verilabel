"""Authentication, RBAC, and sliding-window rate limiting dependencies."""

from __future__ import annotations

import base64
from collections import defaultdict, deque
from dataclasses import dataclass
import hashlib
import hmac
import json
import threading
import time
from typing import Callable
from uuid import UUID

from fastapi import Depends, Header, HTTPException, Request, status
import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import ApiKey, Organization, UserAccount, utc_now


@dataclass(frozen=True)
class AuthContext:
    user_id: UUID | None
    email: str | None
    phone: str | None
    role: str  # client | annotator | admin
    organization_id: UUID | None


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(raw: str) -> bytes:
    padding = "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(raw + padding)


def create_access_token(
    *,
    email: str | None = None,
    phone: str | None = None,
    role: str,
    organization_id: UUID | None = None,
    ttl_seconds: int = 86400,
) -> str:
    """Issue a signed HS256 JWT for local dev, phone OTP, or API clients."""
    norm_email = email.strip().lower() if email else None
    norm_phone = phone.strip() if phone else None
    subject = norm_email or norm_phone or "user"
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload_dict: dict[str, object] = {
        "sub": subject,
        "email": norm_email,
        "phone": norm_phone,
        "role": role,
        "org_id": str(organization_id) if organization_id else None,
        "exp": int(time.time()) + ttl_seconds,
    }
    payload = _b64url_encode(json.dumps(payload_dict).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(
        settings.auth_jwt_secret.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def _decode_local_jwt(token: str) -> dict[str, object] | None:
    parts = token.split(".")
    if len(parts) != 3:
        return None
    try:
        signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
        expected_sig = hmac.new(
            settings.auth_jwt_secret.encode("utf-8"),
            signing_input,
            hashlib.sha256,
        ).digest()
        actual_sig = _b64url_decode(parts[2])
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(parts[1]))
        exp = payload.get("exp")
        if isinstance(exp, (int, float)) and exp < time.time():
            return None
        return payload if isinstance(payload, dict) else None
    except Exception:
        return None


_SUPABASE_TOKEN_CACHE: dict[str, tuple[float, dict[str, object]]] = {}
_SUPABASE_CACHE_LOCK = threading.Lock()


def _verify_supabase_token(token: str) -> dict[str, object] | None:
    api_key = settings.supabase_api_key
    if not settings.supabase_url or not api_key:
        return None
    cache_key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.time()
    with _SUPABASE_CACHE_LOCK:
        cached = _SUPABASE_TOKEN_CACHE.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]
    try:
        resp = httpx.get(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
            headers={
                "Authorization": f"Bearer {token}",
                "apikey": api_key,
            },
            timeout=5.0,
        )
        if resp.status_code != 200:
            return None
        data = resp.json()
        if isinstance(data, dict) and (data.get("email") or data.get("phone")):
            with _SUPABASE_CACHE_LOCK:
                if len(_SUPABASE_TOKEN_CACHE) > 256:
                    _SUPABASE_TOKEN_CACHE.clear()
                _SUPABASE_TOKEN_CACHE[cache_key] = (now + 60.0, data)
            return data
        return None
    except Exception:
        return None


def _upsert_user_from_claims(
    db: Session,
    *,
    email: str | None = None,
    phone: str | None = None,
    default_role: str = "client",
    supabase_uid: str | None = None,
    org_id: UUID | None = None,
) -> UserAccount:
    normalized_email = email.strip().lower() if email else None
    normalized_phone = phone.strip() if phone else None

    user: UserAccount | None = None
    if supabase_uid:
        user = db.scalar(
            select(UserAccount).where(UserAccount.supabase_uid == supabase_uid)
        )
    if user is None and normalized_email:
        user = db.scalar(select(UserAccount).where(UserAccount.email == normalized_email))
    if user is None and normalized_phone:
        user = db.scalar(select(UserAccount).where(UserAccount.phone == normalized_phone))

    if user is not None:
        dirty = False
        if supabase_uid and not user.supabase_uid:
            user.supabase_uid = supabase_uid
            dirty = True
        if normalized_email and not user.email:
            user.email = normalized_email
            dirty = True
        if normalized_phone and not user.phone:
            user.phone = normalized_phone
            dirty = True
        if default_role in {"client", "annotator"} and user.role != default_role and user.role != "admin":
            user.role = default_role
            dirty = True
        if user.role == "client" and user.organization_id is None:
            ws_email = normalized_email or (
                f"{normalized_phone}@phone.verilabel.ai" if normalized_phone else None
            )
            if ws_email:
                existing_org = db.scalar(
                    select(Organization).where(Organization.email == ws_email)
                )
                if existing_org is not None:
                    user.organization_id = existing_org.id
                else:
                    ws_name = (
                        f"{ws_email.split('@')[0].replace('.', ' ').title()} Workspace"
                        if normalized_email
                        else f"Workspace {normalized_phone[-4:]}"
                    )
                    new_org = Organization(
                        name=ws_name[:200],
                        email=ws_email,
                        country="US",
                    )
                    db.add(new_org)
                    db.flush()
                    user.organization_id = new_org.id
                dirty = True
        if dirty:
            db.commit()
            db.refresh(user)
        return user

    resolved_org_id = org_id
    if resolved_org_id is None and default_role == "client":
        ws_email = normalized_email or (
            f"{normalized_phone}@phone.verilabel.ai" if normalized_phone else None
        )
        if ws_email:
            existing_org = db.scalar(
                select(Organization).where(Organization.email == ws_email)
            )
            if existing_org is not None:
                resolved_org_id = existing_org.id
            else:
                ws_name = (
                    f"{ws_email.split('@')[0].replace('.', ' ').title()} Workspace"
                    if normalized_email
                    else f"Workspace {normalized_phone[-4:]}"
                )
                new_org = Organization(
                    name=ws_name[:200],
                    email=ws_email,
                    country="US",
                )
                db.add(new_org)
                db.flush()
                resolved_org_id = new_org.id
        else:
            first_org = db.scalar(select(Organization).order_by(Organization.created_at.asc()))
            resolved_org_id = first_org.id if first_org else None

    user = UserAccount(
        supabase_uid=supabase_uid,
        email=normalized_email,
        phone=normalized_phone,
        role=default_role if default_role in {"client", "annotator", "admin"} else "client",
        organization_id=resolved_org_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def get_optional_user(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> AuthContext | None:
    """Resolve current user from Bearer token or X-API-Key, or enforce 401 when required."""
    if x_api_key:
        raw_key = x_api_key.strip()
        key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
        api_key = db.scalar(
            select(ApiKey).where(ApiKey.key_hash == key_hash, ApiKey.is_active.is_(True))
        )
        if api_key is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or revoked API key.",
            )
        api_key.last_used_at = utc_now()
        db.commit()
        return AuthContext(
            user_id=None,
            email=f"apikey:{api_key.key_prefix}",
            phone=None,
            role="client",
            organization_id=api_key.organization_id,
        )

    if not authorization:
        if settings.is_auth_enforced:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required. Provide a valid Bearer token.",
            )
        return None

    if not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Authorization header format.",
        )

    token = authorization.split(" ", 1)[1].strip()
    local_claims = _decode_local_jwt(token)
    if local_claims and (
        isinstance(local_claims.get("email"), str)
        or isinstance(local_claims.get("phone"), str)
    ):
        raw_org = local_claims.get("org_id")
        org_uuid = UUID(raw_org) if isinstance(raw_org, str) and raw_org else None
        claim_email = local_claims.get("email")
        claim_phone = local_claims.get("phone")
        user = _upsert_user_from_claims(
            db,
            email=claim_email if isinstance(claim_email, str) and claim_email else None,
            phone=claim_phone if isinstance(claim_phone, str) and claim_phone else None,
            default_role=str(local_claims.get("role") or "client"),
            org_id=org_uuid,
        )
        return AuthContext(
            user_id=user.id,
            email=user.email,
            phone=user.phone,
            role=user.role,
            organization_id=user.organization_id,
        )

    sb_user = _verify_supabase_token(token)
    if sb_user and (sb_user.get("email") or sb_user.get("phone")):
        meta = sb_user.get("user_metadata")
        role = (
            str(meta.get("role") or "client")
            if isinstance(meta, dict)
            else "client"
        )
        sb_email = sb_user.get("email")
        sb_phone = sb_user.get("phone")
        user = _upsert_user_from_claims(
            db,
            email=str(sb_email) if isinstance(sb_email, str) and sb_email else None,
            phone=str(sb_phone) if isinstance(sb_phone, str) and sb_phone else None,
            default_role=role,
            supabase_uid=str(sb_user.get("id") or "") or None,
        )
        return AuthContext(
            user_id=user.id,
            email=user.email,
            phone=user.phone,
            role=user.role,
            organization_id=user.organization_id,
        )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired access token.",
    )


def require_client_role(
    user: AuthContext | None = Depends(get_optional_user),
) -> AuthContext | None:
    """Block annotators from client-only endpoints (Gold answers, billing, rejects)."""
    if user is None:
        return None
    if user.role not in {"client", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Client or admin role required for this action.",
        )
    return user


_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    """Clear in-memory rate limit buckets (used in tests)."""
    with _RATE_LOCK:
        _RATE_BUCKETS.clear()


def enforce_rate_limit(
    bucket: str, limit: int, window_seconds: int = 60
) -> Callable[[Request], None]:
    """Return a FastAPI dependency enforcing per-IP sliding-window rate limits."""

    def _dependency(request: Request) -> None:
        client_ip = request.client.host if request.client else "unknown"
        key = f"{bucket}:{client_ip}"
        now = time.monotonic()
        cutoff = now - window_seconds
        with _RATE_LOCK:
            q = _RATE_BUCKETS[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Rate limit exceeded for {bucket}. Try again shortly.",
                )
            q.append(now)

    return _dependency
