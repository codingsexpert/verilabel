"""Automated Gemini / AI pre-label evaluation harness across all test_datasets/.

Usage:
    cd backend && .venv/bin/python scripts/eval_gemini.py
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
import sys
import time
from uuid import uuid4

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.config import settings  # noqa: E402
from app.models import TaskItem  # noqa: E402
from app.services.ai_suggest import suggest_labels_for_batch  # noqa: E402


def _load_dataset_items(path: Path) -> tuple[str, list[TaskItem]]:
    if path.suffix.lower() == ".json":
        payload = json.loads(path.read_text(encoding="utf-8"))
        options = payload.get("options") or ["Positive", "Neutral", "Negative"]
        items = [
            TaskItem(
                id=uuid4(),
                batch_id=uuid4(),
                prompt_text=row["prompt_text"],
                media_url=row.get("media_url"),
                options=options,
                is_gold=bool(row.get("is_gold")),
                expected_label=row.get("expected_label"),
            )
            for row in payload["items"]
        ]
        return payload.get("title", path.name), items

    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    options = ["Positive", "Neutral", "Negative"]
    items = [
        TaskItem(
            id=uuid4(),
            batch_id=uuid4(),
            prompt_text=r["prompt_text"],
            media_url=r.get("media_url") or None,
            options=options,
            is_gold=r.get("is_gold", "").lower() in {"true", "1", "yes"},
            expected_label=r.get("expected_label") or None,
        )
        for r in rows
    ]
    return path.name, items


def main() -> int:
    datasets_dir = REPO_ROOT / "test_datasets"
    files = sorted(
        p for p in datasets_dir.iterdir() if p.suffix.lower() in {".json", ".csv"}
    )
    if not files:
        print("No datasets found in test_datasets/.")
        return 1

    print(
        f"VeriLabel AI Eval Harness | gemini_configured={settings.is_gemini_configured} "
        f"| model={settings.gemini_model}"
    )
    print("-" * 78)

    total_gold = 0
    total_gold_correct = 0
    total_items = 0
    total_valid_options = 0

    for path in files:
        title, items = _load_dataset_items(path)
        t0 = time.perf_counter()
        result = suggest_labels_for_batch(items)
        elapsed_ms = (time.perf_counter() - t0) * 1000

        by_id = {s.task_item_id: s.suggested_label for s in result.suggestions}
        gold_items = [i for i in items if i.is_gold and i.expected_label]
        gold_hits = sum(
            1 for i in gold_items if by_id.get(str(i.id)) == i.expected_label
        )
        valid_opts = sum(
            1 for i in items if by_id.get(str(i.id)) in set(i.options)
        )

        total_gold += len(gold_items)
        total_gold_correct += gold_hits
        total_items += len(items)
        total_valid_options += valid_opts

        acc_pct = (gold_hits / len(gold_items) * 100) if gold_items else 100.0
        print(
            f"{path.name:<36} | {result.source:<18} | "
            f"gold {gold_hits}/{len(gold_items)} ({acc_pct:5.1f}%) | "
            f"valid {valid_opts}/{len(items)} | {elapsed_ms:6.1f}ms | {title}"
        )

    overall_acc = (total_gold_correct / total_gold * 100) if total_gold else 100.0
    print("-" * 78)
    print(
        f"TOTAL: gold {total_gold_correct}/{total_gold} ({overall_acc:.1f}%) | "
        f"option-validity {total_valid_options}/{total_items}"
    )

    if total_valid_options != total_items or overall_acc < 80.0:
        print("EVAL FAILED: Option validity must be 100% and Gold accuracy >= 80%.")
        return 1
    print("EVAL PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
