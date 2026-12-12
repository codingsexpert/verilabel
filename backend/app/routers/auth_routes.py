from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import AuthContext, create_access_token, get_optional_user
from app.config import settings
from app.db import get_db
from app.models import Organization, UserAccount

router = APIRouter(prefix="/api/auth", tags=["auth"])


class DevLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    role: Literal["client", "annotator"] = "client"
    organization_id: UUID | None = None


@router.get("/me")
def get_me(user: AuthContext | None = Depends(get_optional_user)) -> dict[str, object]:
    """Return the authenticated user's profile and RBAC role."""
    if user is None:
        return {
            "authenticated": False,
            "auth_enforced": settings.is_auth_enforced,
            "role": "anonymous_dev",
        }
    return {
        "authenticated": True,
        "auth_enforced": settings.is_auth_enforced,
        "user_id": str(user.user_id) if user.user_id else None,
        "email": user.email,
        "phone": user.phone,
        "role": user.role,
        "organization_id": str(user.organization_id) if user.organization_id else None,
    }


@router.post("/dev-login")
def dev_login(
    payload: DevLoginRequest,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Issue a signed JWT in non-production environments for role testing and local login."""
    if settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dev login is disabled in production. Use Supabase Auth.",
        )

    email = payload.email.strip().lower()
    org_id = payload.organization_id
    if org_id is None and payload.role == "client":
        first_org = db.scalar(select(Organization).order_by(Organization.created_at.asc()))
        org_id = first_org.id if first_org else None

    user = db.scalar(select(UserAccount).where(UserAccount.email == email))
    if user is None:
        user = UserAccount(
            email=email,
            role=payload.role,
            organization_id=org_id,
        )
        db.add(user)
    else:
        user.role = payload.role
        if org_id is not None:
            user.organization_id = org_id
    db.commit()
    db.refresh(user)

    token = create_access_token(
        email=user.email,
        role=user.role,
        organization_id=user.organization_id,
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "role": user.role,
        "email": user.email,
        "organization_id": str(user.organization_id) if user.organization_id else None,
    }
