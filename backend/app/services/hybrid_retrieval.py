"""Hybrid Retrieval using Reciprocal Rank Fusion (RRF) across lexical & char signals."""

from __future__ import annotations

from collections import Counter
import math
import re
from typing import Any

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _word_vec(text: str) -> dict[str, float]:
    tokens = _TOKEN_RE.findall(text.lower())
    if not tokens:
        return {}
    counts = Counter(tokens)
    norm = math.sqrt(sum(c * c for c in counts.values())) or 1.0
    return {t: c / norm for t, c in counts.items()}


def _char_trigram_vec(text: str) -> dict[str, float]:
    clean = re.sub(r"\s+", " ", text.lower().strip())
    if len(clean) < 3:
        return {clean: 1.0} if clean else {}
    grams = [clean[i : i + 3] for i in range(len(clean) - 2)]
    counts = Counter(grams)
    norm = math.sqrt(sum(c * c for c in counts.values())) or 1.0
    return {g: c / norm for g, c in counts.items()}


def _cosine(a: dict[str, float], b: dict[str, float]) -> float:
    if not a or not b:
        return 0.0
    if len(a) > len(b):
        a, b = b, a
    return sum(v * b[k] for k, v in a.items() if k in b)


def reciprocal_rank_fusion(
    ranked_lists: list[list[str]],
    *,
    k: int = 60,
) -> list[tuple[str, float]]:
    """Fuse multiple ranked ID lists using Reciprocal Rank Fusion: Σ 1 / (k + rank)."""
    scores: dict[str, float] = {}
    for ranking in ranked_lists:
        for rank, doc_id in enumerate(ranking, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda x: x[1], reverse=True)


def hybrid_retrieve(
    query: str,
    corpus: list[dict[str, str]],
    *,
    top_k: int = 3,
    dense_scores: dict[str, float] | None = None,
    rrf_k: int = 60,
) -> list[dict[str, Any]]:
    """Retrieve top-k documents fusing word-cosine, char-trigram, and optional dense ranks."""
    if not query.strip() or not corpus:
        return []

    q_word = _word_vec(query)
    q_char = _char_trigram_vec(query)
    by_id = {doc["id"]: doc for doc in corpus}

    word_scored = sorted(
        ((doc["id"], _cosine(q_word, _word_vec(doc["text"]))) for doc in corpus),
        key=lambda x: x[1],
        reverse=True,
    )
    char_scored = sorted(
        ((doc["id"], _cosine(q_char, _char_trigram_vec(doc["text"]))) for doc in corpus),
        key=lambda x: x[1],
        reverse=True,
    )

    ranked_lists = [
        [doc_id for doc_id, _ in word_scored],
        [doc_id for doc_id, _ in char_scored],
    ]
    if dense_scores:
        dense_ranked = sorted(
            ((doc["id"], dense_scores.get(doc["id"], 0.0)) for doc in corpus),
            key=lambda x: x[1],
            reverse=True,
        )
        ranked_lists.append([doc_id for doc_id, _ in dense_ranked])

    fused = reciprocal_rank_fusion(ranked_lists, k=rrf_k)
    word_map = dict(word_scored)
    char_map = dict(char_scored)

    results: list[dict[str, Any]] = []
    for doc_id, rrf_score in fused[: max(1, top_k)]:
        doc = by_id[doc_id]
        results.append(
            {
                "id": doc_id,
                "text": doc["text"],
                "rrf_score": round(rrf_score, 5),
                "word_cosine": round(word_map.get(doc_id, 0.0), 4),
                "char_cosine": round(char_map.get(doc_id, 0.0), 4),
            }
        )
    return results
