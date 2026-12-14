from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import AuthContext, get_optional_user, require_client_role
from app.config import settings
from app.db import get_db
from app.models import Organization
from app.schemas import OrganizationCreate, OrganizationRead
from app.seed import seed_demo_data

router = APIRouter(prefix="/api", tags=["organizations"])


@router.get("/orgs", response_model=list[OrganizationRead])
def list_organizations(
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[Organization]:
    """List AI lab client organizations scoped to the authenticated user."""
    stmt = select(Organization).order_by(Organization.created_at.asc())
    if user is not None and user.role != "admin":
        if user.organization_id is None:
            return []
        stmt = stmt.where(Organization.id == user.organization_id)
    return list(db.scalars(stmt).all())


@router.post("/orgs", response_model=OrganizationRead, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    _: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> Organization:
    """Create a new AI lab client workspace."""
    existing = db.scalar(
        select(Organization).where(Organization.email == payload.email.strip().lower())
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An organization with this email already exists.",
        )

    org = Organization(
        name=payload.name.strip(),
        email=payload.email.strip().lower(),
        country=payload.country.strip().upper(),
    )
    db.add(org)
    db.commit()
    db.refresh(org)
    return org


@router.get("/orgs/{org_id}", response_model=OrganizationRead)
def get_organization(
    org_id: UUID,
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> Organization:
    """Retrieve a single client organization by ID."""
    if (
        user is not None
        and user.role == "client"
        and user.organization_id is not None
        and user.organization_id != org_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this workspace.",
        )
    org = db.get(Organization, org_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found.",
        )
    return org


@router.post("/demo/seed")
def trigger_demo_seed(
    reset: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Seed (or optionally reset) the demo AI lab organization and sample batches."""
    if settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo seed endpoint is disabled in production.",
        )
    org, created_batches = seed_demo_data(db, reset=reset)
    return {
        "organization_id": str(org.id),
        "organization_name": org.name,
        "created_batches": created_batches,
        "reset": reset,
    }
