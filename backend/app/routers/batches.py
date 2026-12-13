import csv
import io
import json
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth import (
    AuthContext,
    enforce_rate_limit,
    get_optional_user,
    require_client_role,
)
from app.config import settings
from app.db import get_db
from app.models import (
    AnnotatorPayout,
    Batch,
    CreditNoteRecord,
    Organization,
    TaskItem,
    utc_now,
)
from app.schemas import (
    AISuggestItem,
    AISuggestResponse,
    BatchAnnotatorRead,
    BatchClientRead,
    BatchCreate,
    BatchRejectRequest,
    BatchRejectResponse,
    BatchSubmitRequest,
    BatchSubmitResponse,
    BatchSummaryRead,
    CreditNoteRead,
)
from app.services.ai_suggest import suggest_labels_for_batch
from app.services.qa_gate import evaluate_batch_quality
from app.services.webhook_dispatch import dispatch_client_webhook
from app.services.stripe_service import (
    StripeConfigurationError,
    StripeGatewayError,
    issue_credit_for_rejected_batch,
    record_verified_labels_meter_event,
)

router = APIRouter(prefix="/api", tags=["batches"])


@router.get("/batches", response_model=list[BatchSummaryRead])
def list_batches(
    organization_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[Batch]:
    """List labelling batches, optionally filtered by client organization."""
    stmt = select(Batch).order_by(Batch.created_at.desc())
    if organization_id is not None:
        stmt = stmt.where(Batch.organization_id == organization_id)
    return list(db.scalars(stmt).all())


@router.post("/batches", response_model=BatchClientRead, status_code=status.HTTP_201_CREATED)
def create_batch(
    payload: BatchCreate,
    _: AuthContext | None = Depends(require_client_role),
    __: None = Depends(enforce_rate_limit("create_batch", 30, 60)),
    db: Session = Depends(get_db),
) -> Batch:
    """Create a labelling batch containing tasks and hidden Gold benchmark items."""
    org = db.get(Organization, payload.organization_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found.",
        )

    gold_count = sum(1 for item in payload.items if item.is_gold)
    batch = Batch(
        organization_id=org.id,
        title=payload.title.strip(),
        data_type=payload.data_type,
        status="pending",
        total_items=len(payload.items),
        gold_items_count=gold_count,
    )
    db.add(batch)
    db.flush()

    for item in payload.items:
        db.add(
            TaskItem(
                batch_id=batch.id,
                prompt_text=item.prompt_text.strip(),
                media_url=item.media_url,
                options=item.options,
                is_gold=item.is_gold,
                expected_label=item.expected_label if item.is_gold else None,
            )
        )

    db.commit()
    loaded = db.scalar(
        select(Batch)
        .options(selectinload(Batch.task_items))
        .where(Batch.id == batch.id)
    )
    assert loaded is not None
    return loaded


@router.get("/batches/{batch_id}", response_model=BatchClientRead | BatchAnnotatorRead)
def get_batch(
    batch_id: UUID,
    view: Literal["annotator", "client"] = Query(default="annotator"),
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> BatchClientRead | BatchAnnotatorRead:
    """Fetch a batch. Annotator view strictly omits Gold benchmark flags and answers."""
    if view == "client" and user is not None and user.role not in {"client", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Annotators cannot access client Gold benchmark answers.",
        )
    batch = db.scalar(
        select(Batch)
        .options(selectinload(Batch.task_items))
        .where(Batch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch not found.",
        )

    if view == "client":
        return BatchClientRead.model_validate(batch)
    return BatchAnnotatorRead.model_validate(batch)


@router.post("/batches/{batch_id}/ai-suggest", response_model=AISuggestResponse)
def ai_suggest_batch_labels(
    batch_id: UUID,
    _: AuthContext | None = Depends(get_optional_user),
    __: None = Depends(enforce_rate_limit("ai_suggest", 20, 60)),
    db: Session = Depends(get_db),
) -> AISuggestResponse:
    """Suggest candidate labels via Gemini API without exposing Gold flags."""
    batch = db.scalar(
        select(Batch)
        .options(selectinload(Batch.task_items))
        .where(Batch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch not found.",
        )

    if batch.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="AI pre-labelling is only available for pending batches.",
        )

    result = suggest_labels_for_batch(batch.task_items)
    return AISuggestResponse(
        batch_id=batch.id,
        source=result.source,
        model=result.model,
        suggestions=[
            AISuggestItem(
                task_item_id=item.task_item_id,
                suggested_label=item.suggested_label,
            )
            for item in result.suggestions
        ],
    )


@router.post("/batches/{batch_id}/submit", response_model=BatchSubmitResponse)
def submit_batch_labels(
    batch_id: UUID,
    payload: BatchSubmitRequest,
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> BatchSubmitResponse:
    """Submit annotator labels, enforce Gold QA Gate, and fire Stripe Meter Event on pass."""
    batch = db.scalar(
        select(Batch)
        .options(selectinload(Batch.task_items))
        .where(Batch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch not found.",
        )

    if batch.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Batch cannot be submitted while status is '{batch.status}'.",
        )

    org = db.get(Organization, batch.organization_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Owning organization not found.",
        )

    submitted_by_id = {
        str(entry.task_item_id): entry.submitted_label for entry in payload.labels
    }
    if len(submitted_by_id) != len(payload.labels):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Duplicate task_item_id entries in submission.",
        )

    try:
        qa_result = evaluate_batch_quality(batch.task_items, submitted_by_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    meter_identifier: str | None = None
    if qa_result.passed:
        try:
            meter_identifier = record_verified_labels_meter_event(
                org=org,
                batch=batch,
                billable_count=qa_result.billable_count,
                db=db,
            )
        except StripeConfigurationError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
            ) from exc
        except StripeGatewayError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
            ) from exc

    for item in batch.task_items:
        item.submitted_label = submitted_by_id[str(item.id)]

    batch.gold_passed_count = qa_result.gold_passed_count
    batch.billable_count = qa_result.billable_count
    batch.submitted_at = utc_now()

    if qa_result.passed:
        batch.status = "verified_billed"
        batch.stripe_meter_event_id = meter_identifier
        gross_cents = qa_result.billable_count * settings.label_price_cents
        payout_cents = qa_result.billable_count * settings.annotator_payout_cents
        margin_cents = max(gross_cents - payout_cents, 0)
        annotator_id = (
            user.email or user.phone or "workbench@verilabel.ai"
            if user is not None
            else "workbench@verilabel.ai"
        )
        db.add(
            AnnotatorPayout(
                batch_id=batch.id,
                annotator_identity=annotator_id,
                verified_labels_count=qa_result.billable_count,
                gross_client_cents=gross_cents,
                annotator_cents=payout_cents,
                platform_margin_cents=margin_cents,
                gold_accuracy_pct=round(qa_result.gold_accuracy * 100),
                status="pending_payout",
            )
        )
        message = (
            f"QA Gate passed ({qa_result.gold_passed_count}/{qa_result.gold_items_count} Gold items). "
            f"{qa_result.billable_count} verified labels reported to Stripe Meter."
        )
    else:
        batch.status = "qa_failed_blocked"
        batch.stripe_meter_event_id = None
        message = (
            f"QA Gate failed ({qa_result.gold_passed_count}/{qa_result.gold_items_count} Gold items). "
            "Billing hard-blocked: $0.00 charged."
        )

    db.commit()

    dispatch_client_webhook(
        webhook_url=org.webhook_url,
        event_type="batch.verified" if qa_result.passed else "batch.qa_failed",
        payload={
            "batch_id": str(batch.id),
            "status": batch.status,
            "gold_accuracy": qa_result.gold_accuracy,
            "billable_count": qa_result.billable_count,
        },
    )

    return BatchSubmitResponse(
        batch_id=batch.id,
        status=batch.status,
        qa_passed=qa_result.passed,
        gold_items_count=qa_result.gold_items_count,
        gold_passed_count=qa_result.gold_passed_count,
        gold_accuracy=qa_result.gold_accuracy,
        billable_count=qa_result.billable_count,
        estimated_charge_cents=qa_result.estimated_charge_cents,
        billing_blocked=qa_result.billing_blocked,
        meter_event_identifier=meter_identifier,
        message=message,
    )


@router.post("/batches/{batch_id}/reject", response_model=BatchRejectResponse)
def reject_delivered_batch(
    batch_id: UUID,
    payload: BatchRejectRequest,
    _: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> BatchRejectResponse:
    """Reject a delivered verified batch after client QA audit and issue Stripe Credit Note."""
    batch = db.get(Batch, batch_id)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch not found.",
        )

    if batch.status != "verified_billed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Only 'verified_billed' batches can be rejected for credit "
                f"(current status: '{batch.status}')."
            ),
        )

    org = db.get(Organization, batch.organization_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Owning organization not found.",
        )

    amount_cents = batch.billable_count * settings.label_price_cents
    clean_reason = payload.reason.strip()

    try:
        credit_result = issue_credit_for_rejected_batch(
            org=org,
            batch=batch,
            amount_cents=amount_cents,
            reason=clean_reason,
            db=db,
        )
    except StripeConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except StripeGatewayError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc

    batch.status = "client_rejected_credited"
    batch.audited_at = utc_now()
    existing_payout = db.scalar(
        select(AnnotatorPayout).where(AnnotatorPayout.batch_id == batch.id)
    )
    if existing_payout is not None:
        existing_payout.status = "reversed_on_reject"

    credit_record = CreditNoteRecord(
        organization_id=batch.organization_id,
        batch_id=batch.id,
        stripe_credit_note_id=credit_result.stripe_credit_id,
        stripe_invoice_id=credit_result.stripe_invoice_id,
        amount_cents=amount_cents,
        reason=clean_reason,
        status="issued",
    )
    db.add(credit_record)
    db.commit()
    db.refresh(credit_record)

    return BatchRejectResponse(
        batch_id=batch.id,
        status=batch.status,
        credit_note=CreditNoteRead.model_validate(credit_record),
        message=(
            f"Batch rejected. Credit of ${amount_cents / 100:.2f} issued via Stripe "
            f"({credit_result.mode}) for the client's next invoice."
        ),
    )


@router.get("/batches/{batch_id}/export")
def export_verified_batch(
    batch_id: UUID,
    format: Literal["json", "csv"] = Query(default="json"),
    _: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> Response:
    """Export QA-verified labels as JSON or CSV for AI model training."""
    batch = db.scalar(
        select(Batch)
        .options(selectinload(Batch.task_items))
        .where(Batch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch not found.",
        )

    if batch.status != "verified_billed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Only QA-verified ('verified_billed') batches can be exported "
                f"(current status: '{batch.status}')."
            ),
        )

    billable_items = [item for item in batch.task_items if not item.is_gold]
    safe_slug = f"verilabel_{str(batch.id)[:8]}"

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["task_item_id", "prompt_text", "media_url", "label"])
        for item in billable_items:
            writer.writerow(
                [
                    str(item.id),
                    item.prompt_text,
                    item.media_url or "",
                    item.submitted_label or "",
                ]
            )
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_slug}.csv"'
            },
        )

    payload = {
        "batch_id": str(batch.id),
        "title": batch.title,
        "data_type": batch.data_type,
        "verified_labels_count": len(billable_items),
        "stripe_meter_event_id": batch.stripe_meter_event_id,
        "items": [
            {
                "task_item_id": str(item.id),
                "prompt_text": item.prompt_text,
                "media_url": item.media_url,
                "label": item.submitted_label,
            }
            for item in billable_items
        ],
    }
    return Response(
        content=json.dumps(payload, indent=2, ensure_ascii=False),
        media_type="application/json; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_slug}.json"'
        },
    )


@router.get("/credit-notes", response_model=list[CreditNoteRead])
def list_credit_notes(
    organization_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[CreditNoteRecord]:
    """List credit notes issued for rejected batches."""
    stmt = select(CreditNoteRecord).order_by(CreditNoteRecord.created_at.desc())
    if organization_id is not None:
        stmt = stmt.where(CreditNoteRecord.organization_id == organization_id)
    return list(db.scalars(stmt).all())
