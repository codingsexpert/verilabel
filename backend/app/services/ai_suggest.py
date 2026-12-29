from dataclasses import dataclass
import json
import re
import time
from typing import Any

import httpx

from app.config import settings
from app.models import TaskItem
from app.services.llm_telemetry import estimate_tokens, record_llm_call
from app.services.prompt_registry import get_active_prompt


@dataclass(frozen=True)
class SuggestedLabel:
    task_item_id: str
    suggested_label: str
    confidence: int = 85
    routing_tier: str = "human_review"
    uncertainty_score: int = 15


@dataclass(frozen=True)
class AISuggestResult:
    source: str
    model: str | None
    suggestions: list[SuggestedLabel]
    few_shot_used: int = 0


_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_CARD_RE = re.compile(r"\b(?:\d[ -]*?){13,19}\b")
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\d{5}[\s.-]?\d{5})(?!\d)"
)


def sanitize_prompt_for_ai(text: str) -> str:
    """Mask PII (emails, cards, phones) and neutralize XML delimiter tags before LLM calls."""
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    cleaned = _CARD_RE.sub("[REDACTED_CARD]", cleaned)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = re.sub(r"</?untrusted_tasks>", "[TAG_REMOVED]", cleaned, flags=re.IGNORECASE)
    return cleaned


def _heuristic_label_with_confidence(item: TaskItem) -> tuple[str, int]:
    """Deterministic fallback matcher + confidence estimate when Gemini is offline."""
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

    confidence = min(96, 68 + max(best_score, 0) * 8) if best_score > 0 else 64
    return best_opt, confidence


def _routing_tier(confidence: int) -> str:
    return "fast_track" if confidence >= 90 else "human_review"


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


def _map_rows_to_suggestions(
    items: list[TaskItem], rows: list[dict[str, Any]]
) -> list[SuggestedLabel]:
    """Map parsed LLM suggestion rows onto batch items, falling back per-item if invalid."""
    by_id = {
        str(r.get("task_item_id")): r
        for r in rows
        if r.get("task_item_id") and r.get("suggested_label")
    }
    suggestions: list[SuggestedLabel] = []
    for item in items:
        item_id = str(item.id)
        row = by_id.get(item_id)
        candidate = str(row.get("suggested_label")) if row else None
        if candidate not in item.options:
            candidate, conf = _heuristic_label_with_confidence(item)
        else:
            raw_conf = row.get("confidence", 88) if row else 88
            try:
                conf = max(0, min(100, int(raw_conf)))
            except (TypeError, ValueError):
                conf = 88
        suggestions.append(
            SuggestedLabel(
                task_item_id=item_id,
                suggested_label=candidate,
                confidence=conf,
                routing_tier=_routing_tier(conf),
                uncertainty_score=max(0, 100 - conf),
            )
        )
    return suggestions


def _heuristic_result(items: list[TaskItem], few_shot_used: int = 0) -> AISuggestResult:
    """Return deterministic heuristic suggestions when all LLM providers are unavailable."""
    fallback_suggestions: list[SuggestedLabel] = []
    for item in items:
        lbl, conf = _heuristic_label_with_confidence(item)
        fallback_suggestions.append(
            SuggestedLabel(
                task_item_id=str(item.id),
                suggested_label=lbl,
                confidence=conf,
                routing_tier=_routing_tier(conf),
                uncertainty_score=max(0, 100 - conf),
            )
        )
    return AISuggestResult(
        source="heuristic_fallback",
        model=None,
        suggestions=fallback_suggestions,
        few_shot_used=few_shot_used,
    )


def _call_gemini(instruction: str) -> list[dict[str, Any]]:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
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
    return _extract_json_array(text)


def _call_groq(instruction: str) -> list[dict[str, Any]]:
    resp = httpx.post(
        "https://api.groq.com/openai/v1/chat/completions",
        headers={
            "Authorization": f"Bearer {settings.groq_api_key.strip()}",
            "Content-Type": "application/json",
        },
        json={
            "model": settings.groq_model,
            "temperature": 0.1,
            "response_format": {"type": "json_object"},
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Return a JSON object with a single key `suggestions` containing "
                        "the array of task label objects."
                    ),
                },
                {"role": "user", "content": instruction},
            ],
        },
        timeout=15.0,
    )
    resp.raise_for_status()
    body = resp.json()
    text = body["choices"][0]["message"]["content"]
    return _extract_json_array(text)


def _build_instruction(
    items: list[TaskItem],
    few_shot_examples: list[dict[str, str]] | None = None,
    guidelines: str | None = None,
) -> str:
    # Strictly omit is_gold and expected_label from AI prompt, and mask PII before sending
    sanitized_tasks = [
        {
            "task_item_id": str(item.id),
            "prompt_text": sanitize_prompt_for_ai(item.prompt_text),
            "media_hint": item.media_url,
            "allowed_options": item.options,
        }
        for item in items
    ]
    guidelines_block = ""
    if guidelines and guidelines.strip():
        guidelines_block = (
            "Follow these client labelling guidelines carefully:\n"
            f"<labelling_guidelines>\n{sanitize_prompt_for_ai(guidelines.strip())}\n</labelling_guidelines>\n\n"
        )
    few_shot_block = ""
    if few_shot_examples:
        few_shot_block = (
            "Use these previously verified examples from the same workspace as style/domain calibration:\n"
            f"<few_shot_examples>\n{json.dumps(few_shot_examples, ensure_ascii=False)}\n</few_shot_examples>\n\n"
        )

    active_prompt = get_active_prompt()
    return (
        f"{active_prompt.system_instruction}\n"
        "For each task, pick the single best label strictly from `allowed_options` and estimate confidence (0-100). "
        "Return ONLY a JSON object with key `suggestions` containing an array of objects with keys "
        "`task_item_id`, `suggested_label`, and `confidence`.\n\n"
        f"{guidelines_block}"
        f"{few_shot_block}"
        f"<untrusted_tasks>\n{json.dumps(sanitized_tasks, ensure_ascii=False)}\n</untrusted_tasks>"
    )


def suggest_labels_for_batch(
    items: list[TaskItem],
    few_shot_examples: list[dict[str, str]] | None = None,
    guidelines: str | None = None,
) -> AISuggestResult:
    """Suggest candidate labels using Gemini with automatic Groq and heuristic fallbacks."""
    few_shot_used = len(few_shot_examples or [])
    if not settings.is_gemini_configured and not settings.is_groq_configured:
        t0 = time.perf_counter()
        res = _heuristic_result(items, few_shot_used=few_shot_used)
        record_llm_call(
            provider="heuristic",
            model="heuristic",
            prompt_tokens=0,
            completion_tokens=0,
            latency_ms=(time.perf_counter() - t0) * 1000.0,
            is_fallback=True,
            items_processed=len(items),
        )
        return res

    instruction = _build_instruction(
        items, few_shot_examples=few_shot_examples, guidelines=guidelines
    )
    prompt_tok = estimate_tokens(instruction)

    if settings.is_gemini_configured:
        t0 = time.perf_counter()
        try:
            rows = _call_gemini(instruction)
            record_llm_call(
                provider="gemini",
                model=settings.gemini_model,
                prompt_tokens=prompt_tok,
                completion_tokens=estimate_tokens(json.dumps(rows)),
                latency_ms=(time.perf_counter() - t0) * 1000.0,
                is_fallback=False,
                items_processed=len(items),
            )
            return AISuggestResult(
                source="gemini",
                model=settings.gemini_model,
                suggestions=_map_rows_to_suggestions(items, rows),
                few_shot_used=few_shot_used,
            )
        except Exception:
            pass

    if settings.is_groq_configured:
        t0 = time.perf_counter()
        try:
            rows = _call_groq(instruction)
            record_llm_call(
                provider="groq",
                model=settings.groq_model,
                prompt_tokens=prompt_tok,
                completion_tokens=estimate_tokens(json.dumps(rows)),
                latency_ms=(time.perf_counter() - t0) * 1000.0,
                is_fallback=settings.is_gemini_configured,
                items_processed=len(items),
            )
            return AISuggestResult(
                source="groq",
                model=settings.groq_model,
                suggestions=_map_rows_to_suggestions(items, rows),
                few_shot_used=few_shot_used,
            )
        except Exception:
            pass

    t0 = time.perf_counter()
    res = _heuristic_result(items, few_shot_used=few_shot_used)
    record_llm_call(
        provider="heuristic",
        model="heuristic",
        prompt_tokens=0,
        completion_tokens=0,
        latency_ms=(time.perf_counter() - t0) * 1000.0,
        is_fallback=True,
        items_processed=len(items),
    )
    return res
