from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import AuthContext, get_optional_user, require_client_role
from app.db import get_db
from app.models import AnnotatorPayout, Batch

router = APIRouter(prefix="/api/payouts", tags=["payouts"])


@router.get("/summary")
def get_payouts_summary(
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Return two-sided marketplace annotator earnings, accuracy reputation, and platform margin."""
    stmt = select(AnnotatorPayout).order_by(AnnotatorPayout.created_at.desc())
    if user is not None and user.role == "annotator":
        identity = user.email or user.phone
        if identity:
            stmt = stmt.where(AnnotatorPayout.annotator_identity == identity)
        else:
            stmt = stmt.where(AnnotatorPayout.id.is_(None))
    elif user is not None and user.role == "client":
        if user.organization_id is not None:
            org_batch_ids = select(Batch.id).where(
                Batch.organization_id == user.organization_id
            )
            stmt = stmt.where(AnnotatorPayout.batch_id.in_(org_batch_ids))
        else:
            stmt = stmt.where(AnnotatorPayout.id.is_(None))

    rows = list(db.scalars(stmt).all())
    batch_ids = [r.batch_id for r in rows]
    batch_titles: dict[UUID, str] = {}
    if batch_ids:
        for b in db.scalars(select(Batch).where(Batch.id.in_(batch_ids))).all():
            batch_titles[b.id] = b.title

    active_rows = [r for r in rows if r.status != "reversed_on_reject"]
    pending_cents = sum(r.annotator_cents for r in active_rows if r.status == "pending_payout")
    paid_cents = sum(r.annotator_cents for r in active_rows if r.status == "paid")
    total_earned_cents = pending_cents + paid_cents
    verified_labels = sum(r.verified_labels_count for r in active_rows)
    platform_margin_cents = sum(r.platform_margin_cents for r in active_rows)
    avg_accuracy = (
        round(sum(r.gold_accuracy_pct for r in active_rows) / len(active_rows))
        if active_rows
        else 100
    )

    return {
        "total_earned_cents": total_earned_cents,
        "pending_payout_cents": pending_cents,
        "paid_cents": paid_cents,
        "verified_labels_count": verified_labels,
        "avg_gold_accuracy_pct": avg_accuracy,
        "platform_margin_cents": platform_margin_cents,
        "payouts": [
            {
                "id": str(r.id),
                "batch_id": str(r.batch_id),
                "batch_title": batch_titles.get(r.batch_id, "Batch"),
                "annotator_identity": _mask_identity(r.annotator_identity),
                "verified_labels_count": r.verified_labels_count,
                "annotator_cents": r.annotator_cents,
                "platform_margin_cents": r.platform_margin_cents,
                "gold_accuracy_pct": r.gold_accuracy_pct,
                "status": r.status,
                "stripe_transfer_id": r.stripe_transfer_id,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ],
    }


def _mask_identity(raw: str) -> str:
    val = raw.strip()
    if "@" in val:
        local, domain = val.split("@", 1)
        return f"{local[:2]}***@{domain}"
    if len(val) > 4:
        return f"***{val[-4:]}"
    return val or "annotator"


def _reputation_tier(avg_acc: float, verified_count: int) -> str:
    if avg_acc >= 95.0 and verified_count >= 50:
        return "Principal QA"
    if avg_acc >= 88.0:
        return "Senior Reviewer"
    return "Verified"


@router.get("/leaderboard")
def get_annotator_leaderboard(
    _: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Return anonymized annotator leaderboard with reputation tiers."""
    rows = db.scalars(select(AnnotatorPayout)).all()
    grouped: dict[str, list[AnnotatorPayout]] = {}
    for r in rows:
        grouped.setdefault(r.annotator_identity, []).append(r)

    leaders: list[dict[str, object]] = []
    for identity, items in grouped.items():
        verified = sum(i.verified_labels_count for i in items)
        earned_cents = sum(i.annotator_cents for i in items)
        avg_acc = round(
            sum(i.gold_accuracy_pct for i in items) / len(items), 1
        )
        leaders.append(
            {
                "display_name": _mask_identity(identity),
                "verified_labels_count": verified,
                "avg_gold_accuracy_pct": avg_acc,
                "total_earned_cents": earned_cents,
                "batches_completed": len(items),
                "tier": _reputation_tier(avg_acc, verified),
            }
        )

    leaders.sort(
        key=lambda x: (
            float(x["avg_gold_accuracy_pct"]),  # type: ignore[arg-type]
            int(x["verified_labels_count"]),  # type: ignore[arg-type]
        ),
        reverse=True,
    )
    return {"leaders": leaders[:10]}


@router.post("/{payout_id}/settle")
def settle_payout(
    payout_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Settle a pending annotator payout (simulating Stripe Connect Express transfer in sandbox)."""
    record = db.get(AnnotatorPayout, payout_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Payout record not found."
        )
    if (
        user is not None
        and user.role == "client"
        and user.organization_id is not None
    ):
        batch = db.get(Batch, record.batch_id)
        if batch is None or batch.organization_id != user.organization_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to settle payouts for another workspace.",
            )
    if record.status != "pending_payout":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot settle payout in status '{record.status}'.",
        )

    record.status = "paid"
    record.stripe_transfer_id = f"tr_sandbox_{str(record.id)[:8]}"
    db.commit()
    db.refresh(record)
    return {
        "id": str(record.id),
        "status": record.status,
        "annotator_cents": record.annotator_cents,
        "stripe_transfer_id": record.stripe_transfer_id,
    }
