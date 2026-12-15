"""AI Engineering utilities: Mini-RAG few-shot retrieval, semantic dedup, Kappa consensus, and Gold evals."""

from __future__ import annotations

from collections import Counter
import math
import re
import time
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Batch, TaskItem
from app.services.ai_suggest import (
    _build_instruction,
    _call_gemini,
    _call_groq,
    _heuristic_result,
    _map_rows_to_suggestions,
    sanitize_prompt_for_ai,
)

_WORD_RE = re.compile(r"[a-z0-9]+")


def _text_vector(text: str) -> dict[str, float]:
    """Build an L2-normalized bag-of-words + char-trigram embedding vector."""
    cleaned = re.sub(r"\s+", " ", text.lower().strip())
    if not cleaned:
        return {}
    counts: Counter[str] = Counter()
    words = _WORD_RE.findall(cleaned)
    for w in words:
        counts[f"w:{w}"] += 1.5
    for i in range(len(words) - 1):
        counts[f"b:{words[i]}_{words[i + 1]}"] += 1.2
    padded = f" {cleaned} "
    for i in range(max(0, len(padded) - 2)):
        counts[f"c:{padded[i:i + 3]}"] += 0.4

    norm = math.sqrt(sum(v * v for v in counts.values()))
    if norm == 0:
        return {}
    return {k: v / norm for k, v in counts.items()}


def cosine_similarity(v1: dict[str, float], v2: dict[str, float]) -> float:
    """Compute cosine similarity between two sparse L2-normalized vectors."""
    if not v1 or not v2:
        return 0.0
    if len(v1) > len(v2):
        v1, v2 = v2, v1
    return sum(val * v2[key] for key, val in v1.items() if key in v2)


def analyze_batch_semantics(
    items: list[TaskItem], threshold: float = 0.86
) -> dict[str, Any]:
    """Detect near-duplicate task clusters and Gold benchmark leakage via embeddings."""
    non_gold = [i for i in items if not i.is_gold][:350]
    gold = [i for i in items if i.is_gold][:100]

    vecs = {str(i.id): _text_vector(i.prompt_text) for i in [*non_gold, *gold]}

    # Union-Find for near-duplicate clusters among non-gold items
    parent = {str(i.id): str(i.id) for i in non_gold}

    def find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    duplicate_pairs: list[dict[str, Any]] = []
    for idx in range(len(non_gold)):
        a = non_gold[idx]
        va = vecs[str(a.id)]
        for jdx in range(idx + 1, len(non_gold)):
            b = non_gold[jdx]
            sim = cosine_similarity(va, vecs[str(b.id)])
            if sim >= threshold:
                ra, rb = find(str(a.id)), find(str(b.id))
                if ra != rb:
                    parent[rb] = ra
                duplicate_pairs.append(
                    {
                        "item_a_id": str(a.id),
                        "item_b_id": str(b.id),
                        "prompt_a": a.prompt_text[:120],
                        "prompt_b": b.prompt_text[:120],
                        "similarity": round(sim, 3),
                    }
                )

    clusters: dict[str, list[str]] = {}
    for item in non_gold:
        root = find(str(item.id))
        clusters.setdefault(root, []).append(str(item.id))
    duplicate_clusters = [c for c in clusters.values() if len(c) > 1]

    gold_leakage: list[dict[str, Any]] = []
    for item in non_gold:
        vi = vecs[str(item.id)]
        for g in gold:
            sim = cosine_similarity(vi, vecs[str(g.id)])
            if sim >= threshold:
                gold_leakage.append(
                    {
                        "task_item_id": str(item.id),
                        "gold_item_id": str(g.id),
                        "task_prompt": item.prompt_text[:120],
                        "gold_prompt": g.prompt_text[:120],
                        "similarity": round(sim, 3),
                    }
                )

    total_non_gold = len(non_gold)
    redundant_count = max(0, total_non_gold - len(clusters))
    dedup_savings_pct = (
        round((redundant_count / total_non_gold) * 100, 1) if total_non_gold > 0 else 0.0
    )

    return {
        "total_non_gold": total_non_gold,
        "unique_clusters_count": len(clusters),
        "redundant_items_count": redundant_count,
        "dedup_savings_pct": dedup_savings_pct,
        "duplicate_clusters_count": len(duplicate_clusters),
        "duplicate_pairs": duplicate_pairs[:10],
        "gold_leakage_count": len(gold_leakage),
        "gold_leakage": gold_leakage[:10],
        "similarity_threshold": threshold,
    }


def retrieve_few_shot_examples(
    db: Session,
    organization_id: UUID,
    current_batch_id: UUID,
    items: list[TaskItem],
    limit: int = 4,
) -> list[dict[str, str]]:
    """Retrieve diverse, PII-safe verified labels from org history for dynamic few-shot prompting."""
    if not items:
        return []

    past_items = db.scalars(
        select(TaskItem)
        .join(Batch, TaskItem.batch_id == Batch.id)
        .where(
            Batch.organization_id == organization_id,
            Batch.id != current_batch_id,
            Batch.status.in_(["qa_passed", "invoiced"]),
            TaskItem.is_gold.is_(False),
            TaskItem.submitted_label.is_not(None),
        )
        .order_by(Batch.created_at.desc())
        .limit(60)
    ).all()

    if not past_items:
        return []

    allowed_option_set = {opt for item in items for opt in item.options}
    query_vec = _text_vector(" ".join(i.prompt_text for i in items[:12]))

    scored: list[tuple[float, TaskItem]] = []
    for past in past_items:
        if not past.submitted_label or past.submitted_label not in allowed_option_set:
            continue
        sim = cosine_similarity(query_vec, _text_vector(past.prompt_text))
        scored.append((sim, past))

    scored.sort(key=lambda pair: pair[0], reverse=True)

    selected: list[dict[str, str]] = []
    seen_labels: set[str] = set()
    # First pass: prefer label diversity
    for _, past in scored:
        lbl = str(past.submitted_label)
        if lbl not in seen_labels:
            seen_labels.add(lbl)
            selected.append(
                {
                    "prompt_text": sanitize_prompt_for_ai(past.prompt_text[:220]),
                    "verified_label": lbl,
                }
            )
            if len(selected) >= limit:
                return selected

    # Second pass: fill remaining slots with highest similarity
    selected_prompts = {ex["prompt_text"] for ex in selected}
    for _, past in scored:
        snippet = sanitize_prompt_for_ai(past.prompt_text[:220])
        if snippet in selected_prompts:
            continue
        selected.append({"prompt_text": snippet, "verified_label": str(past.submitted_label)})
        if len(selected) >= limit:
            break
    return selected


def compute_cohens_kappa(labels_a: list[str], labels_b: list[str]) -> float:
    """Compute Cohen's Kappa inter-rater agreement score in [-1.0, 1.0]."""
    n = len(labels_a)
    if n == 0 or n != len(labels_b):
        return 0.0
    observed = sum(1 for a, b in zip(labels_a, labels_b) if a == b) / n
    counts_a = Counter(labels_a)
    counts_b = Counter(labels_b)
    all_labels = set(counts_a) | set(counts_b)
    expected = sum((counts_a[lbl] / n) * (counts_b[lbl] / n) for lbl in all_labels)
    if expected >= 1.0 - 1e-9:
        return 1.0 if observed >= 1.0 - 1e-9 else 0.0
    return round((observed - expected) / (1.0 - expected), 3)


def _run_provider_pass(
    provider: str, items: list[TaskItem]
) -> tuple[dict[str, tuple[str, int]], str, int]:
    """Run a single LLM provider (or heuristic fallback) and return {id: (label, conf)}, source, latency_ms."""
    instruction = _build_instruction(items)
    t0 = time.perf_counter()
    if provider == "gemini" and settings.is_gemini_configured:
        try:
            rows = _call_gemini(instruction)
            suggs = _map_rows_to_suggestions(items, rows)
            ms = round((time.perf_counter() - t0) * 1000)
            return ({s.task_item_id: (s.suggested_label, s.confidence) for s in suggs}, "gemini", ms)
        except Exception:
            pass
    if provider == "groq" and settings.is_groq_configured:
        try:
            rows = _call_groq(instruction)
            suggs = _map_rows_to_suggestions(items, rows)
            ms = round((time.perf_counter() - t0) * 1000)
            return ({s.task_item_id: (s.suggested_label, s.confidence) for s in suggs}, "groq", ms)
        except Exception:
            pass

    fallback = _heuristic_result(items)
    ms = round((time.perf_counter() - t0) * 1000)
    return (
        {s.task_item_id: (s.suggested_label, s.confidence) for s in fallback.suggestions},
        "heuristic_fallback",
        ms,
    )


def evaluate_multi_model_consensus(non_gold: list[TaskItem]) -> dict[str, Any]:
    """Cross-check human labels against both Gemini and Groq with Cohen's Kappa."""
    sample = non_gold[:60]
    gemini_map, gemini_src, _ = _run_provider_pass("gemini", sample)
    groq_map, groq_src, _ = _run_provider_pass("groq", sample)

    human_labels: list[str] = []
    gemini_labels: list[str] = []
    groq_labels: list[str] = []
    jury_labels: list[str] = []

    disputed: list[dict[str, Any]] = []
    agreed = 0
    human_gemini_agree = 0
    human_groq_agree = 0
    inter_model_agree = 0

    for item in sample:
        tid = str(item.id)
        h_lbl = str(item.submitted_label)
        g_lbl, g_conf = gemini_map[tid]
        q_lbl, q_conf = groq_map[tid]

        human_labels.append(h_lbl)
        gemini_labels.append(g_lbl)
        groq_labels.append(q_lbl)

        if g_lbl == h_lbl:
            human_gemini_agree += 1
        if q_lbl == h_lbl:
            human_groq_agree += 1
        if g_lbl == q_lbl:
            inter_model_agree += 1

        # Jury opinion: if both models agree, use that; otherwise pick higher-confidence model
        jury_lbl = g_lbl if g_lbl == q_lbl else (g_lbl if g_conf >= q_conf else q_lbl)
        jury_conf = round((g_conf + q_conf) / 2) if g_lbl == q_lbl else max(g_conf, q_conf)
        jury_labels.append(jury_lbl)

        if h_lbl == g_lbl == q_lbl:
            agreed += 1
        else:
            status = (
                "human_vs_jury_dispute" if g_lbl == q_lbl and h_lbl != g_lbl else "model_split_dispute"
            )
            disputed.append(
                {
                    "task_item_id": tid,
                    "prompt_text": item.prompt_text,
                    "annotator_label": h_lbl,
                    "second_opinion_label": jury_lbl,
                    "gemini_label": g_lbl,
                    "groq_label": q_lbl,
                    "confidence": jury_conf,
                    "consensus_status": status,
                }
            )

    n = len(sample)
    return {
        "total_checked": n,
        "agreement_count": agreed,
        "consensus_pct": round((agreed / n) * 100),
        "human_gemini_agreement_pct": round((human_gemini_agree / n) * 100),
        "human_groq_agreement_pct": round((human_groq_agree / n) * 100),
        "inter_model_agreement_pct": round((inter_model_agree / n) * 100),
        "human_vs_jury_kappa": compute_cohens_kappa(human_labels, jury_labels),
        "gemini_vs_groq_kappa": compute_cohens_kappa(gemini_labels, groq_labels),
        "models_used": {"gemini": gemini_src, "groq": groq_src},
        "disputed_items": disputed,
    }


def _macro_f1(y_true: list[str], y_pred: list[str]) -> float:
    labels = sorted(set(y_true) | set(y_pred))
    if not labels:
        return 0.0
    f1s: list[float] = []
    for lbl in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p == lbl)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != lbl and p == lbl)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p != lbl)
        if tp == 0 and (fp > 0 or fn > 0):
            f1s.append(0.0)
        elif tp == 0:
            continue
        else:
            prec = tp / (tp + fp)
            rec = tp / (tp + fn)
            f1s.append((2 * prec * rec) / (prec + rec))
    return round(sum(f1s) / len(f1s), 3) if f1s else 0.0


def evaluate_models_on_gold(gold_items: list[TaskItem]) -> dict[str, Any]:
    """Benchmark Gemini vs Groq on hidden Gold items (accuracy, Macro-F1, latency)."""
    valid_gold = [g for g in gold_items if g.expected_label][:40]
    if not valid_gold:
        return {
            "gold_items_count": 0,
            "winner": "tie",
            "models": {},
            "breakdown": [],
        }

    gemini_map, gemini_src, gemini_ms = _run_provider_pass("gemini", valid_gold)
    groq_map, groq_src, groq_ms = _run_provider_pass("groq", valid_gold)

    y_true = [str(g.expected_label) for g in valid_gold]
    g_pred = [gemini_map[str(g.id)][0] for g in valid_gold]
    q_pred = [groq_map[str(g.id)][0] for g in valid_gold]

    g_acc = round(sum(1 for t, p in zip(y_true, g_pred) if t == p) / len(valid_gold) * 100, 1)
    q_acc = round(sum(1 for t, p in zip(y_true, q_pred) if t == p) / len(valid_gold) * 100, 1)
    g_f1 = _macro_f1(y_true, g_pred)
    q_f1 = _macro_f1(y_true, q_pred)

    if g_acc > q_acc:
        winner = "gemini"
    elif q_acc > g_acc:
        winner = "groq"
    elif g_f1 > q_f1:
        winner = "gemini"
    elif q_f1 > g_f1:
        winner = "groq"
    else:
        winner = "tie"

    breakdown = [
        {
            "task_item_id": str(g.id),
            "prompt_text": g.prompt_text[:140],
            "expected_label": g.expected_label,
            "gemini_label": gemini_map[str(g.id)][0],
            "groq_label": groq_map[str(g.id)][0],
        }
        for g in valid_gold
    ]

    return {
        "gold_items_count": len(valid_gold),
        "winner": winner,
        "models": {
            "gemini": {
                "model": settings.gemini_model if gemini_src == "gemini" else "heuristic_fallback",
                "source": gemini_src,
                "gold_accuracy_pct": g_acc,
                "macro_f1": g_f1,
                "latency_ms": gemini_ms,
            },
            "groq": {
                "model": settings.groq_model if groq_src == "groq" else "heuristic_fallback",
                "source": groq_src,
                "gold_accuracy_pct": q_acc,
                "macro_f1": q_f1,
                "latency_ms": groq_ms,
            },
        },
        "breakdown": breakdown,
    }


def compute_batch_analytics(items: list[TaskItem]) -> dict[str, Any]:
    """Compute label distribution across non-Gold tasks and Gold confusion matrix."""
    non_gold_labelled = [
        i for i in items if not i.is_gold and i.submitted_label
    ]
    dist_counts = Counter(str(i.submitted_label) for i in non_gold_labelled)
    total_labelled = len(non_gold_labelled)

    all_options: list[str] = []
    seen_opts: set[str] = set()
    for item in items:
        for opt in item.options:
            if opt not in seen_opts:
                seen_opts.add(opt)
                all_options.append(opt)

    distribution = [
        {
            "label": opt,
            "count": dist_counts.get(opt, 0),
            "pct": round((dist_counts.get(opt, 0) / total_labelled) * 100, 1)
            if total_labelled > 0
            else 0.0,
        }
        for opt in all_options
    ]

    gold_evaluated = [
        i for i in items if i.is_gold and i.expected_label and i.submitted_label
    ]
    matrix: dict[str, dict[str, int]] = {
        exp: {pred: 0 for pred in all_options} for exp in all_options
    }
    gold_correct = 0
    for g in gold_evaluated:
        exp = str(g.expected_label)
        pred = str(g.submitted_label)
        if exp in matrix and pred in matrix[exp]:
            matrix[exp][pred] += 1
        if exp == pred:
            gold_correct += 1

    gold_accuracy_pct = (
        round((gold_correct / len(gold_evaluated)) * 100, 1)
        if gold_evaluated
        else None
    )

    return {
        "total_labelled": total_labelled,
        "distribution": distribution,
        "gold_evaluated_count": len(gold_evaluated),
        "gold_accuracy_pct": gold_accuracy_pct,
        "labels": all_options,
        "confusion_matrix": matrix,
    }
