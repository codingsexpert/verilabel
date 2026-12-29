import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utc_now() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class Organization(Base):
    """Foreign AI lab client workspace mapped to a Stripe Customer."""

    __tablename__ = "organizations"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    country: Mapped[str] = mapped_column(String(16), nullable=False, default="US")
    stripe_customer_id: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True
    )
    stripe_subscription_id: Mapped[str | None] = mapped_column(
        String(128), nullable=True
    )
    subscription_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="inactive"
    )
    webhook_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )

    batches: Mapped[list["Batch"]] = relationship(
        back_populates="organization", cascade="all, delete-orphan"
    )
    credit_notes: Mapped[list["CreditNoteRecord"]] = relationship(
        back_populates="organization", cascade="all, delete-orphan"
    )


class Batch(Base):
    """A labelling batch containing normal tasks and hidden Gold benchmark items."""

    __tablename__ = "batches"
    __table_args__ = (
        Index("ix_batches_org_created_at", "organization_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    data_type: Mapped[str] = mapped_column(
        String(64), nullable=False, default="text_classification"
    )
    guidelines: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(64), nullable=False, default="pending", index=True
    )
    total_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    gold_items_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    gold_passed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    billable_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    stripe_meter_event_id: Mapped[str | None] = mapped_column(
        String(128), nullable=True
    )
    stripe_invoice_id: Mapped[str | None] = mapped_column(
        String(128), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    audited_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    organization: Mapped["Organization"] = relationship(back_populates="batches")
    task_items: Mapped[list["TaskItem"]] = relationship(
        back_populates="batch", cascade="all, delete-orphan"
    )
    credit_notes: Mapped[list["CreditNoteRecord"]] = relationship(
        back_populates="batch", cascade="all, delete-orphan"
    )


class TaskItem(Base):
    """Individual labelling task inside a batch."""

    __tablename__ = "task_items"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    batch_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    prompt_text: Mapped[str] = mapped_column(Text, nullable=False)
    media_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    options: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    is_gold: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    expected_label: Mapped[str | None] = mapped_column(String(255), nullable=True)
    submitted_label: Mapped[str | None] = mapped_column(String(255), nullable=True)

    batch: Mapped["Batch"] = relationship(back_populates="task_items")


class CreditNoteRecord(Base):
    """Credit note or balance adjustment issued when a delivered batch is rejected."""

    __tablename__ = "credit_notes"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    batch_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    stripe_credit_note_id: Mapped[str] = mapped_column(
        String(128), nullable=False, unique=True
    )
    stripe_invoice_id: Mapped[str | None] = mapped_column(
        String(128), nullable=True
    )
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="issued"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )

    organization: Mapped["Organization"] = relationship(back_populates="credit_notes")
    batch: Mapped["Batch"] = relationship(back_populates="credit_notes")


class WebhookEvent(Base):
    """Processed Stripe webhook IDs for strict idempotency."""

    __tablename__ = "webhook_events"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    event_type: Mapped[str] = mapped_column(String(128), nullable=False)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class UserAccount(Base):
    """Authenticated user account mapped to an Organization and RBAC role."""

    __tablename__ = "user_accounts"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    supabase_uid: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True
    )
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, unique=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True, unique=True)
    role: Mapped[str] = mapped_column(
        String(32), nullable=False, default="client"
    )  # client | annotator | admin
    organization_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )


class ApiKey(Base):
    """Hashed B2B developer API key (vl_live_...) scoped to an Organization."""

    __tablename__ = "api_keys"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    key_prefix: Mapped[str] = mapped_column(String(24), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class AnnotatorPayout(Base):
    """Two-sided marketplace payout ledger tracking annotator earnings and platform margin."""

    __tablename__ = "annotator_payouts"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    batch_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("batches.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    annotator_identity: Mapped[str] = mapped_column(
        String(255), nullable=False, default="workbench@verilabel.ai"
    )
    verified_labels_count: Mapped[int] = mapped_column(Integer, nullable=False)
    gross_client_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    annotator_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    platform_margin_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    gold_accuracy_pct: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending_payout"
    )  # pending_payout | paid | reversed_on_reject
    stripe_transfer_id: Mapped[str | None] = mapped_column(
        String(128), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
