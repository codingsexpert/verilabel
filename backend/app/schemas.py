from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    email: str = Field(min_length=3, max_length=255)
    country: str = Field(default="US", min_length=2, max_length=16)


class OrganizationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    country: str
    stripe_customer_id: str | None
    stripe_subscription_id: str | None
    subscription_status: str
    created_at: datetime


class TaskItemCreate(BaseModel):
    prompt_text: str = Field(min_length=3)
    media_url: str | None = Field(default=None, max_length=500)
    options: list[str] = Field(min_length=2)
    is_gold: bool = False
    expected_label: str | None = None

    @model_validator(mode="after")
    def validate_gold_and_media(self) -> "TaskItemCreate":
        if self.media_url:
            cleaned = self.media_url.strip()
            if not (cleaned.startswith("/samples/") or cleaned.startswith("https://")):
                raise ValueError(
                    "media_url must be a relative /samples/... path or an https:// URL."
                )
            self.media_url = cleaned
        if self.is_gold:
            if not self.expected_label or self.expected_label not in self.options:
                raise ValueError(
                    "Gold benchmark items must specify an expected_label present in options."
                )
        return self


class TaskItemAnnotatorRead(BaseModel):
    """Annotator-safe task view: never exposes is_gold or expected_label."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    batch_id: UUID
    prompt_text: str
    media_url: str | None
    options: list[str]
    submitted_label: str | None


class TaskItemClientRead(BaseModel):
    """Client audit view: exposes Gold benchmark status and expected answers."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    batch_id: UUID
    prompt_text: str
    media_url: str | None
    options: list[str]
    is_gold: bool
    expected_label: str | None
    submitted_label: str | None


class BatchCreate(BaseModel):
    organization_id: UUID
    title: str = Field(min_length=3, max_length=255)
    data_type: Literal[
        "text_classification", "rlhf_ranking", "image_classification"
    ] = "text_classification"
    guidelines: str | None = Field(default=None, max_length=2000)
    items: list[TaskItemCreate] = Field(min_length=2)

    @model_validator(mode="after")
    def validate_batch_composition(self) -> "BatchCreate":
        gold_count = sum(1 for item in self.items if item.is_gold)
        non_gold_count = len(self.items) - gold_count
        if gold_count < 1:
            raise ValueError(
                "Batch must contain at least 1 hidden Gold benchmark item for quality gating."
            )
        if non_gold_count < 1:
            raise ValueError(
                "Batch must contain at least 1 billable (non-Gold) item."
            )
        return self


class BatchSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    title: str
    data_type: str
    guidelines: str | None = None
    status: str
    total_items: int
    gold_items_count: int
    gold_passed_count: int
    billable_count: int
    stripe_meter_event_id: str | None
    stripe_invoice_id: str | None
    created_at: datetime
    submitted_at: datetime | None
    audited_at: datetime | None


class BatchClientRead(BatchSummaryRead):
    task_items: list[TaskItemClientRead]


class BatchAnnotatorRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    title: str
    data_type: str
    guidelines: str | None = None
    status: str
    total_items: int
    billable_count: int
    created_at: datetime
    submitted_at: datetime | None
    task_items: list[TaskItemAnnotatorRead]


class LabelSubmissionItem(BaseModel):
    task_item_id: UUID
    submitted_label: str = Field(min_length=1, max_length=255)


class BatchSubmitRequest(BaseModel):
    labels: list[LabelSubmissionItem] = Field(min_length=1)
    elapsed_seconds: float | None = Field(default=None, ge=0.0)
    ai_assisted: bool = False


class BatchSubmitResponse(BaseModel):
    batch_id: UUID
    status: str
    qa_passed: bool
    gold_items_count: int
    gold_passed_count: int
    gold_accuracy: float
    billable_count: int
    estimated_charge_cents: int
    billing_blocked: bool
    speed_trap_flagged: bool = False
    meter_event_identifier: str | None
    message: str


class BatchRejectRequest(BaseModel):
    reason: str = Field(
        default="Client QA audit failed post-delivery quality review",
        min_length=3,
        max_length=500,
    )


class CreditNoteRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    batch_id: UUID
    stripe_credit_note_id: str
    stripe_invoice_id: str | None
    amount_cents: int
    reason: str
    status: str
    created_at: datetime


class BatchRejectResponse(BaseModel):
    batch_id: UUID
    status: str
    credit_note: CreditNoteRead
    message: str


class AISuggestItem(BaseModel):
    task_item_id: str
    suggested_label: str
    confidence: int = 85
    routing_tier: str = "human_review"
    uncertainty_score: int = 15


class AISuggestResponse(BaseModel):
    batch_id: UUID
    source: str
    model: str | None
    few_shot_used: int = 0
    total_items: int = 0
    offset: int = 0
    has_more: bool = False
    suggestions: list[AISuggestItem]
