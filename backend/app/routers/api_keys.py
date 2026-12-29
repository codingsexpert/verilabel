import hashlib
import secrets
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import AuthContext, enforce_rate_limit, require_client_role
from app.db import get_db
from app.models import ApiKey, Organization
from app.services.webhook_dispatch import dispatch_client_webhook, is_safe_webhook_url

router = APIRouter(prefix="/api", tags=["developer-api"])


def _assert_org_access(user: AuthContext | None, org_id: UUID) -> None:
    """Enforce strict tenant isolation for authenticated client users."""
    if (
        user is not None
        and user.role == "client"
        and user.organization_id is not None
        and user.organization_id != org_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this organization's resources.",
        )


class ApiKeyCreateRequest(BaseModel):
    organization_id: UUID
    name: str = Field(min_length=2, max_length=120)


class WebhookUpdateRequest(BaseModel):
    webhook_url: str | None = Field(default=None, max_length=500)


@router.get("/keys")
def list_api_keys(
    organization_id: UUID = Query(...),
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> list[dict[str, object]]:
    """List developer API keys for an organization (prefixes only, never hashes)."""
    _assert_org_access(user, organization_id)
    keys = db.scalars(
        select(ApiKey)
        .where(ApiKey.organization_id == organization_id)
        .order_by(ApiKey.created_at.desc())
    ).all()
    return [
        {
            "id": str(k.id),
            "name": k.name,
            "key_prefix": k.key_prefix,
            "is_active": k.is_active,
            "created_at": k.created_at.isoformat(),
            "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
        }
        for k in keys
    ]


@router.post("/keys", status_code=status.HTTP_201_CREATED)
def create_api_key(
    payload: ApiKeyCreateRequest,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Generate a new vl_live_... API key. Raw secret is returned once."""
    _assert_org_access(user, payload.organization_id)
    org = db.get(Organization, payload.organization_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found."
        )

    raw_key = f"vl_live_{secrets.token_hex(16)}"
    key_prefix = raw_key[:16]
    key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()

    record = ApiKey(
        organization_id=org.id,
        name=payload.name.strip(),
        key_prefix=key_prefix,
        key_hash=key_hash,
        is_active=True,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return {
        "id": str(record.id),
        "name": record.name,
        "key_prefix": record.key_prefix,
        "api_key": raw_key,
        "created_at": record.created_at.isoformat(),
    }


@router.delete("/keys/{key_id}")
def revoke_api_key(
    key_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Revoke a developer API key."""
    record = db.get(ApiKey, key_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="API key not found."
        )
    _assert_org_access(user, record.organization_id)
    record.is_active = False
    db.commit()
    return {"id": str(record.id), "is_active": False}


@router.patch("/orgs/{org_id}/webhook")
def update_org_webhook(
    org_id: UUID,
    payload: WebhookUpdateRequest,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Configure an HTTPS outbound webhook URL for batch QA and credit events."""
    _assert_org_access(user, org_id)
    org = db.get(Organization, org_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found."
        )
    cleaned = (payload.webhook_url or "").strip() or None
    if cleaned and not is_safe_webhook_url(cleaned):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Webhook URL must be a valid public https:// endpoint (no localhost or private IPs).",
        )
    org.webhook_url = cleaned
    db.commit()
    return {"organization_id": str(org.id), "webhook_url": org.webhook_url}


@router.post("/orgs/{org_id}/webhook/test")
def test_org_webhook(
    org_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    _: None = Depends(enforce_rate_limit("webhook_test", 10, 60)),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Dispatch a signed webhook.test ping to the organization's configured HTTPS endpoint."""
    _assert_org_access(user, org_id)
    org = db.get(Organization, org_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found."
        )
    if not org.webhook_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Save an HTTPS webhook URL first before testing.",
        )
    delivered = dispatch_client_webhook(
        webhook_url=org.webhook_url,
        event_type="webhook.test",
        payload={
            "organization_id": str(org.id),
            "organization_name": org.name,
            "message": "VeriLabel HMAC-SHA256 test ping",
        },
    )
    return {
        "organization_id": str(org.id),
        "webhook_url": org.webhook_url,
        "event_type": "webhook.test",
        "delivered": delivered,
        "message": (
            "Test ping delivered (HTTP 2xx)."
            if delivered
            else "Endpoint unreachable or returned non-2xx status."
        ),
    }
