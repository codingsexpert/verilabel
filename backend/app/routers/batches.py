import csv
import hashlib
import io
import json
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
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
from app.services.ai_advanced import (
    compute_confidence_calibration,
    dawid_skene_em,
    detect_label_drift,
    optimize_selective_threshold,
)
from app.services.ai_engine import (
    analyze_batch_semantics,
    compute_batch_analytics,
    evaluate_models_on_gold,
    evaluate_multi_model_consensus,
    retrieve_few_shot_examples,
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


def _csv_safe(value: str | None) -> str:
    """Neutralize spreadsheet formula injection characters in CSV exports."""
    if not value:
        return ""
    if value[0] in {"=", "+", "-", "@", "\t", "\r"}:
        return f"'{value}"
    return value


@router.get("/batches", response_model=list[BatchSummaryRead])
def list_batches(
    organization_id: UUID | None = Query(default=None),
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[Batch]:
    """List labelling batches, scoped to the authenticated client's organization."""
    stmt = select(Batch).order_by(Batch.created_at.desc())
    if user is not None and user.role == "client" and user.organization_id is not None:
        if organization_id is not None and organization_id != user.organization_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have access to this workspace's batches.",
            )
        stmt = stmt.where(Batch.organization_id == user.organization_id)
    elif organization_id is not None:
        stmt = stmt.where(Batch.organization_id == organization_id)
    return list(db.scalars(stmt).all())


@router.post("/batches", response_model=BatchClientRead, status_code=status.HTTP_201_CREATED)
def create_batch(
    payload: BatchCreate,
    user: AuthContext | None = Depends(require_client_role),
    __: None = Depends(enforce_rate_limit("create_batch", 30, 60)),
    db: Session = Depends(get_db),
) -> Batch:
    """Create a labelling batch containing tasks and hidden Gold benchmark items."""
    if (
        user is not None
        and user.role == "client"
        and user.organization_id is not None
        and payload.organization_id != user.organization_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot create batches in another organization's workspace.",
        )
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
        guidelines=payload.guidelines.strip() if payload.guidelines else None,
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
    if view == "client":
        if user is not None and user.role not in {"client", "admin"}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Annotators cannot access client Gold benchmark answers.",
            )
        batch = _load_authorized_batch(db, batch_id, user)
        return BatchClientRead.model_validate(batch)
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
    return BatchAnnotatorRead.model_validate(batch)


@router.post("/batches/{batch_id}/ai-suggest", response_model=AISuggestResponse)
def ai_suggest_batch_labels(
    batch_id: UUID,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
    _: AuthContext | None = Depends(get_optional_user),
    __: None = Depends(enforce_rate_limit("ai_suggest", 20, 60)),
    db: Session = Depends(get_db),
) -> AISuggestResponse:
    """Suggest candidate labels in chunks via Gemini/Groq without exposing Gold flags."""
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

    ordered_items = sorted(batch.task_items, key=lambda t: str(t.id))
    total_items = len(ordered_items)
    chunk = ordered_items[offset : offset + limit]
    if not chunk:
        return AISuggestResponse(
            batch_id=batch.id,
            source="none",
            model=None,
            few_shot_used=0,
            total_items=total_items,
            offset=offset,
            has_more=False,
            suggestions=[],
        )

    few_shot = retrieve_few_shot_examples(
        db=db,
        organization_id=batch.organization_id,
        current_batch_id=batch.id,
        items=chunk,
    )
    result = suggest_labels_for_batch(
        chunk,
        few_shot_examples=few_shot,
        guidelines=batch.guidelines,
    )
    return AISuggestResponse(
        batch_id=batch.id,
        source=result.source,
        model=result.model,
        few_shot_used=result.few_shot_used,
        total_items=total_items,
        offset=offset,
        has_more=(offset + len(chunk)) < total_items,
        suggestions=[
            AISuggestItem(
                task_item_id=item.task_item_id,
                suggested_label=item.suggested_label,
                confidence=item.confidence,
                routing_tier=item.routing_tier,
                uncertainty_score=item.uncertainty_score,
            )
            for item in result.suggestions
        ],
    )


@router.post("/batches/{batch_id}/submit", response_model=BatchSubmitResponse)
def submit_batch_labels(
    batch_id: UUID,
    payload: BatchSubmitRequest,
    background_tasks: BackgroundTasks,
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> BatchSubmitResponse:
    """Submit annotator labels, enforce Gold QA Gate, and fire Stripe Meter Event on pass."""
    batch = db.scalar(
        select(Batch)
        .options(selectinload(Batch.task_items))
        .where(Batch.id == batch_id)
        .with_for_update()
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

    # Anti-bot speed-trap: reject unrealistically fast bulk submissions
    min_human_seconds = len(payload.labels) * (0.35 if payload.ai_assisted else 0.8)
    speed_trap_flagged = bool(
        len(payload.labels) >= 3
        and payload.elapsed_seconds is not None
        and payload.elapsed_seconds < min_human_seconds
    )
    effective_passed = qa_result.passed and not speed_trap_flagged
    effective_billable = qa_result.billable_count if effective_passed else 0
    effective_charge_cents = qa_result.estimated_charge_cents if effective_passed else 0
    effective_blocked = qa_result.billing_blocked or speed_trap_flagged

    meter_identifier: str | None = None
    if effective_passed:
        try:
            meter_identifier = record_verified_labels_meter_event(
                org=org,
                batch=batch,
                billable_count=effective_billable,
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
    batch.billable_count = effective_billable
    batch.submitted_at = utc_now()

    if effective_passed:
        batch.status = "verified_billed"
        batch.stripe_meter_event_id = meter_identifier
        gross_cents = effective_billable * settings.label_price_cents
        payout_cents = effective_billable * settings.annotator_payout_cents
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
                verified_labels_count=effective_billable,
                gross_client_cents=gross_cents,
                annotator_cents=payout_cents,
                platform_margin_cents=margin_cents,
                gold_accuracy_pct=round(qa_result.gold_accuracy * 100),
                status="pending_payout",
            )
        )
        message = (
            f"QA Gate passed ({qa_result.gold_passed_count}/{qa_result.gold_items_count} Gold items). "
            f"{effective_billable} verified labels reported to Stripe Meter."
        )
    elif speed_trap_flagged:
        batch.status = "qa_failed_blocked"
        batch.stripe_meter_event_id = None
        message = (
            f"Anti-bot speed trap triggered: submitted in {payload.elapsed_seconds:.1f}s "
            f"(min {min_human_seconds:.1f}s required). Billing hard-blocked: $0.00 charged."
        )
    else:
        batch.status = "qa_failed_blocked"
        batch.stripe_meter_event_id = None
        message = (
            f"QA Gate failed ({qa_result.gold_passed_count}/{qa_result.gold_items_count} Gold items). "
            "Billing hard-blocked: $0.00 charged."
        )

    db.commit()

    if org.webhook_url:
        background_tasks.add_task(
            dispatch_client_webhook,
            webhook_url=org.webhook_url,
            event_type="batch.verified" if effective_passed else "batch.qa_failed",
            payload={
                "batch_id": str(batch.id),
                "status": batch.status,
                "gold_accuracy": qa_result.gold_accuracy,
                "billable_count": effective_billable,
                "speed_trap_flagged": speed_trap_flagged,
            },
        )

    return BatchSubmitResponse(
        batch_id=batch.id,
        status=batch.status,
        qa_passed=effective_passed,
        gold_items_count=qa_result.gold_items_count,
        gold_passed_count=qa_result.gold_passed_count,
        gold_accuracy=qa_result.gold_accuracy,
        billable_count=effective_billable,
        estimated_charge_cents=effective_charge_cents,
        billing_blocked=effective_blocked,
        speed_trap_flagged=speed_trap_flagged,
        meter_event_identifier=meter_identifier,
        message=message,
    )


@router.post("/batches/{batch_id}/reject", response_model=BatchRejectResponse)
def reject_delivered_batch(
    batch_id: UUID,
    payload: BatchRejectRequest,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> BatchRejectResponse:
    """Reject a delivered verified batch after client QA audit and issue Stripe Credit Note."""
    batch = _load_authorized_batch(db, batch_id, user)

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
    format: Literal["json", "csv", "jsonl"] = Query(default="json"),
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> Response:
    """Export QA-verified labels as JSON, JSONL (HuggingFace), or CSV."""
    batch = _load_authorized_batch(db, batch_id, user)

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
                    _csv_safe(item.prompt_text),
                    _csv_safe(item.media_url),
                    _csv_safe(item.submitted_label),
                ]
            )
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_slug}.csv"'
            },
        )

    if format == "jsonl":
        lines = [
            json.dumps(
                {
                    "id": str(item.id),
                    "text": item.prompt_text,
                    "media_url": item.media_url,
                    "label": item.submitted_label,
                    "batch_id": str(batch.id),
                },
                ensure_ascii=False,
            )
            for item in billable_items
        ]
        return Response(
            content="\n".join(lines) + ("\n" if lines else ""),
            media_type="application/x-ndjson; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_slug}.jsonl"'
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


@router.get("/batches/{batch_id}/certificate")
def get_batch_certificate(
    batch_id: UUID,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Return a public, tamper-evident Quality Certificate for a batch (no raw gold answers)."""
    batch = db.scalar(
        select(Batch)
        .options(selectinload(Batch.task_items), selectinload(Batch.organization))
        .where(Batch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch not found.",
        )

    billable_items = sorted(
        (item for item in batch.task_items if not item.is_gold),
        key=lambda x: str(x.id),
    )
    hasher = hashlib.sha256()
    for item in billable_items:
        row = f"{item.id}|{item.prompt_text}|{item.submitted_label or ''}\n"
        hasher.update(row.encode("utf-8"))

    gold_accuracy_pct = (
        round((batch.gold_passed_count / batch.gold_items_count) * 100)
        if batch.gold_items_count > 0
        else 0
    )

    return {
        "batch_id": str(batch.id),
        "title": batch.title,
        "organization_name": batch.organization.name if batch.organization else "VeriLabel Workspace",
        "data_type": batch.data_type,
        "status": batch.status,
        "verified": batch.status == "verified_billed",
        "total_items": batch.total_items,
        "billable_count": batch.billable_count,
        "gold_items_count": batch.gold_items_count,
        "gold_passed_count": batch.gold_passed_count,
        "gold_accuracy_pct": gold_accuracy_pct,
        "dataset_sha256": hasher.hexdigest(),
        "stripe_meter_event_id": batch.stripe_meter_event_id,
        "created_at": batch.created_at.isoformat(),
        "submitted_at": batch.submitted_at.isoformat() if batch.submitted_at else None,
    }


@router.post("/batches/{batch_id}/consensus")
def check_batch_consensus(
    batch_id: UUID,
    _: None = Depends(enforce_rate_limit("consensus", 10, 60)),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Cross-check human labels against Gemini + Groq jury with Cohen's Kappa."""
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

    non_gold = [item for item in batch.task_items if not item.is_gold and item.submitted_label]
    if not non_gold:
        return {
            "batch_id": str(batch.id),
            "total_checked": 0,
            "agreement_count": 0,
            "consensus_pct": 0,
            "human_gemini_agreement_pct": 0,
            "human_groq_agreement_pct": 0,
            "inter_model_agreement_pct": 0,
            "human_vs_jury_kappa": 0.0,
            "gemini_vs_groq_kappa": 0.0,
            "models_used": {},
            "disputed_items": [],
        }

    result = evaluate_multi_model_consensus(non_gold)
    return {"batch_id": str(batch.id), **result}


def _load_authorized_batch(
    db: Session, batch_id: UUID, user: AuthContext | None
) -> Batch:
    """Load a batch with task items and verify client workspace ownership."""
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
    if (
        user is not None
        and user.role == "client"
        and user.organization_id is not None
        and batch.organization_id != user.organization_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this batch.",
        )
    return batch


@router.post("/batches/{batch_id}/ai-eval")
def run_gold_ai_eval(
    batch_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Benchmark Gemini vs Groq accuracy, Macro-F1, and latency on hidden Gold items."""
    batch = _load_authorized_batch(db, batch_id, user)
    gold_items = [item for item in batch.task_items if item.is_gold]
    return {"batch_id": str(batch.id), **evaluate_models_on_gold(gold_items)}


@router.get("/batches/{batch_id}/semantic-audit")
def run_semantic_audit(
    batch_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Detect near-duplicate tasks and Gold benchmark leakage using text embeddings."""
    batch = _load_authorized_batch(db, batch_id, user)
    return {"batch_id": str(batch.id), **analyze_batch_semantics(batch.task_items)}


@router.get("/batches/{batch_id}/analytics")
def get_batch_analytics(
    batch_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Return label distribution and Gold confusion matrix for a batch."""
    batch = _load_authorized_batch(db, batch_id, user)
    return {"batch_id": str(batch.id), **compute_batch_analytics(batch.task_items)}


@router.get("/batches/{batch_id}/drift")
def get_batch_label_drift(
    batch_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Detect label distribution drift (JS Divergence & PSI) vs historical org batches."""
    batch = _load_authorized_batch(db, batch_id, user)
    current_labels = [
        str(i.submitted_label)
        for i in batch.task_items
        if not i.is_gold and i.submitted_label
    ]
    prior_batches = list(
        db.scalars(
            select(Batch)
            .options(selectinload(Batch.task_items))
            .where(
                Batch.organization_id == batch.organization_id,
                Batch.id != batch.id,
                Batch.status == "verified_billed",
            )
        ).all()
    )
    baseline_labels = [
        str(i.submitted_label)
        for pb in prior_batches
        for i in pb.task_items
        if not i.is_gold and i.submitted_label
    ]
    return {
        "batch_id": str(batch.id),
        "baseline_batches_count": len(prior_batches),
        **detect_label_drift(baseline_labels, current_labels),
    }


@router.post("/batches/{batch_id}/calibration")
def run_batch_calibration(
    batch_id: UUID,
    max_error_rate: float = Query(default=0.05, ge=0.0, le=0.5),
    user: AuthContext | None = Depends(require_client_role),
    _: None = Depends(enforce_rate_limit("ai_calibration", 10, 60)),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Compute ECE, Brier Score, and Risk-Coverage selective threshold on Gold items."""
    batch = _load_authorized_batch(db, batch_id, user)
    gold_items = [i for i in batch.task_items if i.is_gold and i.expected_label]
    if not gold_items:
        return {
            "batch_id": str(batch.id),
            "model": None,
            "calibration": compute_confidence_calibration([]),
            "selective_classification": optimize_selective_threshold(
                [], max_error_rate=max_error_rate
            ),
        }

    result = suggest_labels_for_batch(gold_items, guidelines=batch.guidelines)
    by_id = {str(s.task_item_id): s for s in result.suggestions}
    preds = [
        {
            "confidence": by_id[str(g.id)].confidence if str(g.id) in by_id else 0.0,
            "correct": (
                str(g.id) in by_id
                and by_id[str(g.id)].suggested_label == g.expected_label
            ),
        }
        for g in gold_items
    ]
    return {
        "batch_id": str(batch.id),
        "source": result.source,
        "model": result.model,
        "calibration": compute_confidence_calibration(preds),
        "selective_classification": optimize_selective_threshold(
            preds, max_error_rate=max_error_rate
        ),
    }


@router.post("/batches/{batch_id}/dawid-skene")
def run_batch_dawid_skene(
    batch_id: UUID,
    user: AuthContext | None = Depends(require_client_role),
    _: None = Depends(enforce_rate_limit("dawid_skene", 10, 60)),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Run Dawid-Skene EM truth inference & entropy scoring across human + AI raters."""
    batch = _load_authorized_batch(db, batch_id, user)
    non_gold = [
        i for i in batch.task_items if not i.is_gold and i.submitted_label
    ]
    if not non_gold:
        return {"batch_id": str(batch.id), **dawid_skene_em([])}

    ai_res = suggest_labels_for_batch(non_gold, guidelines=batch.guidelines)
    by_id = {str(s.task_item_id): s for s in ai_res.suggestions}
    observations = [
        {
            "human": str(i.submitted_label),
            "ai_assistant": (
                by_id[str(i.id)].suggested_label
                if str(i.id) in by_id
                else str(i.submitted_label)
            ),
        }
        for i in non_gold
    ]
    return {
        "batch_id": str(batch.id),
        "ai_source": ai_res.source,
        **dawid_skene_em(observations),
    }


@router.get("/credit-notes", response_model=list[CreditNoteRead])
def list_credit_notes(
    organization_id: UUID | None = Query(default=None),
    user: AuthContext | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[CreditNoteRecord]:
    """List credit notes issued for rejected batches, scoped to client's organization."""
    stmt = select(CreditNoteRecord).order_by(CreditNoteRecord.created_at.desc())
    if user is not None and user.role != "admin":
        if user.organization_id is None:
            return []
        stmt = stmt.where(CreditNoteRecord.organization_id == user.organization_id)
    elif organization_id is not None:
        stmt = stmt.where(CreditNoteRecord.organization_id == organization_id)
    return list(db.scalars(stmt).all())
