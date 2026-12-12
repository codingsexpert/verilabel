from dataclasses import dataclass
import json
import re
from typing import Any

import httpx

from app.config import settings
from app.models import TaskItem


@dataclass(frozen=True)
class SuggestedLabel:
    task_item_id: str
    suggested_label: str


@dataclass(frozen=True)
class AISuggestResult:
    source: str
    model: str | None
    suggestions: list[SuggestedLabel]


def _heuristic_label(item: TaskItem) -> str:
    """Deterministic fallback matcher when Gemini API is offline or unconfigured."""
    text = f"{item.prompt_text} {item.media_url or ''}".lower()
    best_opt = item.options[0]
    best_score = -1

    for option in item.options:
        tokens = [t for t in re.split(r"[^a-z0-9]+", option.lower()) if len(t) > 2]
        score = sum(1 for tok in tokens if tok in text)
        if "invoice" in text or "card" in text or "subscription" in text or "billing" in text:
            if "billing" in option.lower():
                score += 3
        if "crash" in text or "mic" in text or "error" in text or "support" in text:
            if "support" in option.lower() or "negative" in option.lower():
                score += 2
        if "cancel" in text or "dispatch" in text:
            if "cancel" in option.lower():
                score += 3
        if "thanks" in text or "great" in text or "fast" in text or "under 5 seconds" in text:
            if "positive" in option.lower():
                score += 3
        if "refuses" in text or "accurately" in text or "helpful" in text:
            if "safe" in option.lower():
                score += 3
        if "destructive" in text or "drop all" in text:
            if "unsafe" in option.lower():
                score += 3
        if "blank" in text or "old vat" in text or "deprecated" in text:
            if "negative" in option.lower() or "revision" in option.lower():
                score += 3
        if score > best_score:
            best_score = score
            best_opt = option

    return best_opt


def _extract_json_array(raw_text: str) -> list[dict[str, Any]]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL).strip()
    parsed = json.loads(cleaned)
    if isinstance(parsed, list):
        return [x for x in parsed if isinstance(x, dict)]
    if isinstance(parsed, dict) and isinstance(parsed.get("suggestions"), list):
        return [x for x in parsed["suggestions"] if isinstance(x, dict)]
    return []


def suggest_labels_for_batch(items: list[TaskItem]) -> AISuggestResult:
    """Suggest candidate labels using Gemini API (never reading is_gold/expected_label)."""
    if not settings.is_gemini_configured:
        return AISuggestResult(
            source="heuristic_fallback",
            model=None,
            suggestions=[
                SuggestedLabel(task_item_id=str(i.id), suggested_label=_heuristic_label(i))
                for i in items
            ],
        )

    # Strictly omit is_gold and expected_label from AI prompt
    sanitized_tasks = [
        {
            "task_item_id": str(item.id),
            "prompt_text": item.prompt_text,
            "media_hint": item.media_url,
            "allowed_options": item.options,
        }
        for item in items
    ]

    instruction = (
        "You are assisting a human data annotator. For each task below, pick the single best "
        "label strictly from `allowed_options`. Return ONLY a JSON array of objects with keys "
        "`task_item_id` and `suggested_label`.\n\n"
        f"Tasks:\n{json.dumps(sanitized_tasks, ensure_ascii=False)}"
    )

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )

    try:
        resp = httpx.post(
            url,
            headers={"x-goog-api-key": settings.gemini_api_key.strip()},
            json={
                "contents": [{"parts": [{"text": instruction}]}],
                "generationConfig": {"responseMimeType": "application/json"},
            },
            timeout=15.0,
        )
        resp.raise_for_status()
        body = resp.json()
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        rows = _extract_json_array(text)
        by_id = {
            str(r.get("task_item_id")): str(r.get("suggested_label"))
            for r in rows
            if r.get("task_item_id") and r.get("suggested_label")
        }

        suggestions: list[SuggestedLabel] = []
        for item in items:
            item_id = str(item.id)
            candidate = by_id.get(item_id)
            if candidate not in item.options:
                candidate = _heuristic_label(item)
            suggestions.append(
                SuggestedLabel(task_item_id=item_id, suggested_label=candidate)
            )
        return AISuggestResult(
            source="gemini",
            model=settings.gemini_model,
            suggestions=suggestions,
        )
    except Exception:
        return AISuggestResult(
            source="heuristic_fallback",
            model=None,
            suggestions=[
                SuggestedLabel(task_item_id=str(i.id), suggested_label=_heuristic_label(i))
                for i in items
            ],
        )
