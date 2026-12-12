from dataclasses import dataclass

from app.config import settings
from app.models import TaskItem


@dataclass(frozen=True)
class QAEvaluationResult:
    """Outcome of evaluating submitted labels against hidden Gold benchmark items."""

    passed: bool
    gold_items_count: int
    gold_passed_count: int
    gold_accuracy: float
    billable_count: int
    estimated_charge_cents: int
    billing_blocked: bool


def evaluate_batch_quality(
    items: list[TaskItem],
    submitted_by_id: dict[str, str],
) -> QAEvaluationResult:
    """Validate label completeness and run the Gold-Set Quality Gate.

    Raises ValueError if any task is missing a label or uses an invalid option.
    """
    if not items:
        raise ValueError("Batch has no task items to evaluate.")

    gold_items = [item for item in items if item.is_gold]
    if not gold_items:
        raise ValueError("Batch has no Gold benchmark items configured.")

    for item in items:
        item_id_str = str(item.id)
        if item_id_str not in submitted_by_id:
            raise ValueError(f"Missing label submission for task item {item_id_str}.")
        chosen = submitted_by_id[item_id_str]
        if chosen not in item.options:
            raise ValueError(
                f"Invalid label '{chosen}' for task item {item_id_str}."
            )

    gold_passed_count = sum(
        1
        for item in gold_items
        if submitted_by_id[str(item.id)] == item.expected_label
    )
    gold_items_count = len(gold_items)
    gold_accuracy = round(gold_passed_count / gold_items_count, 4)

    passed = gold_accuracy >= settings.qa_pass_threshold
    non_gold_count = len(items) - gold_items_count
    billable_count = non_gold_count if passed else 0
    estimated_charge_cents = billable_count * settings.label_price_cents

    return QAEvaluationResult(
        passed=passed,
        gold_items_count=gold_items_count,
        gold_passed_count=gold_passed_count,
        gold_accuracy=gold_accuracy,
        billable_count=billable_count,
        estimated_charge_cents=estimated_charge_cents,
        billing_blocked=not passed,
    )
