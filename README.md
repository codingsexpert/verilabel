<div align="center">

# VeriLabel

**Quality-gated AI data labelling and metered billing platform.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-AWS_EC2-111113?style=for-the-badge&logo=amazonaws&logoColor=white)](https://verilabel-ai.duckdns.org)
[![API Docs](https://img.shields.io/badge/OpenAPI-Swagger-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://verilabel-ai.duckdns.org/docs)
[![Tests](https://img.shields.io/badge/pytest-47%2F47-16A34A?style=for-the-badge&logo=pytest&logoColor=white)](backend/tests)
[![License](https://img.shields.io/badge/License-All_Rights_Reserved-B91C1C?style=for-the-badge)](LICENSE)

![Python](https://img.shields.io/badge/Python-3.12%2F3.13-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Meters-635BFF?style=flat-square&logo=stripe&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-Flash_Lite-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-Fallback-F55036?style=flat-square)

</div>

---

## What is VeriLabel?

**VeriLabel** is a full-stack B2B human-in-the-loop (HITL) AI data labelling platform built with **FastAPI** and **Next.js 16**.

### Problem
On standard labelling platforms, AI teams pay per label even when annotators rush through tasks, submit random clicks, or mislabel edge cases. Poor training labels silently degrade model quality and waste budget.

### Solution
Every batch in VeriLabel embeds **hidden Gold benchmark items** (known ground-truth answers) that are strictly stripped from annotator views (`TaskItemAnnotatorRead`), plus an **anti-bot speed trap** that checks minimum human review time:

| State | Condition | Outcome |
| --- | --- | --- |
| **Verified** | Gold accuracy `>= 80%` and review time passes speed trap | Stripe meter event billed (`$0.50/label`), annotator payout recorded (`$0.30/label`), tamper-evident `SHA-256` certificate generated |
| **Blocked** | Gold accuracy `< 80%` or speed trap triggered | Hard-blocked at **`$0.00`**, signed HMAC-SHA256 webhook alerts client |
| **Rejected** | Post-delivery client QA dispute | Stripe Credit Note issued, annotator payout reversed |

---

## Core Features

### 1. Client Portal (`/client`)
- Upload CSV/JSON batches with hidden Gold benchmark items and optional labelling guidelines.
- Run **AI Engineering Lab** diagnostics directly on any batch: Gold Eval, Cohen's Kappa consensus, semantic dedup & Gold leakage, confusion matrix, ECE calibration & risk-coverage optimizer, label-shift drift (PSI), and Dawid-Skene EM rater reliability.
- Export QA-verified datasets as **CSV**, **JSONL** (HuggingFace format), or **JSON**.
- Manage per-organization **`X-API-Key`** developer tokens, outbound HTTPS webhooks, Stripe billing meters, and credit notes.

### 2. Team Workbench (`/workbench`)
- Annotators never see `is_gold` or `expected_label` fields.
- Chunked AI pre-labelling (Gemini → Groq → deterministic heuristic) with confidence scores and uncertainty-based **Hardest First** sorting.
- Bulk fast-track accept for high-confidence (`>= 90%`) items and keyboard-first labelling (`1`–`4`).
- Tracks annotator payouts, verified label counts, accuracy reputation tiers, and anonymized leaderboard.

### 3. Public QA Verification (`/verify/[batchId]`)
- Generates a shareable, tamper-evident **`SHA-256`** quality certificate proving Gold QA pass rate and billable counts without exposing raw Gold answers.

### 4. End-to-End Flow

```mermaid
flowchart LR
    C["Client Uploads Batch + Hidden Gold"] --> AI["AI Pre-Label (Gemini → Groq → Heuristic)"]
    AI --> W["Annotator Workbench (Hidden Gold)"]
    W --> QA{"Gold QA >= 80% & Speed Trap"}
    QA -- "PASS" --> ST["Stripe Meter ($0.50) + Payout ($0.30)"]
    QA -- "FAIL / BOT" --> BL["$0.00 Hard-Blocked"]
    ST --> EX["Export (CSV/JSONL/JSON) + Certificate"]
    ST --> WH["Async HMAC-SHA256 Webhook"]
    BL --> WH
```

---

## Live Links

- **App:** https://verilabel-ai.duckdns.org
- **Client Portal & AI Lab:** https://verilabel-ai.duckdns.org/client
- **Workbench:** https://verilabel-ai.duckdns.org/workbench
- **API Docs (Swagger):** https://verilabel-ai.duckdns.org/docs
- **Observability:** [`/api/health`](https://verilabel-ai.duckdns.org/api/health) · [`/metrics`](https://verilabel-ai.duckdns.org/metrics) · [`/api/ops/llm-telemetry`](https://verilabel-ai.duckdns.org/api/ops/llm-telemetry)

---

## AI Engineering & LLMOps

| Component | Implementation | Source |
| --- | --- | --- |
| Multi-LLM fallback | Gemini primary → Groq (`openai/gpt-oss-20b`) → heuristic | [`ai_suggest.py`](backend/app/services/ai_suggest.py) |
| Prompt & PII guards | `<untrusted_tasks>` prompt-injection isolation, regex PII masking (email/phone/card) | [`ai_suggest.py`](backend/app/services/ai_suggest.py) |
| Dynamic few-shot (Mini-RAG) | Injects PII-safe verified examples from workspace history | [`ai_engine.py`](backend/app/services/ai_engine.py) |
| Hybrid retrieval (RRF) | Word cosine + char-trigram + optional dense ranking via `Σ 1/(k+rank)` | [`hybrid_retrieval.py`](backend/app/services/hybrid_retrieval.py) |
| Semantic dedup & leakage | TF-IDF + char-trigram cosine similarity (`0.85`) | [`ai_engine.py`](backend/app/services/ai_engine.py) |
| Model evals & consensus | Gold Accuracy, Macro-F1, latency, and **Cohen's Kappa ($\kappa$)** | [`ai_engine.py`](backend/app/services/ai_engine.py) |
| Calibration & selective routing | **ECE**, **Brier Score**, reliability bins, and risk-coverage threshold ($\tau$) | [`ai_advanced.py`](backend/app/services/ai_advanced.py) |
| Drift & truth inference | **JS Divergence**, **PSI**, **Dawid-Skene EM**, and normalized Shannon entropy | [`ai_advanced.py`](backend/app/services/ai_advanced.py) |
| Conformal prediction | Split-conformal quantile `q_hat` with `(1 − α)` coverage sets | [`conformal.py`](backend/app/services/conformal.py) |
| Prompt registry & FinOps | Versioned prompts (`v1`/`v2`, SHA-256), Macro-F1 gate, token/`$`/`p95` telemetry | [`prompt_registry.py`](backend/app/services/prompt_registry.py) · [`llm_telemetry.py`](backend/app/services/llm_telemetry.py) |

---

## Benchmarks

Evaluated on a 12-item multilingual (English + Hinglish) sentiment/support set with live Gemini and Groq APIs:

| Metric | Target | Result |
| --- | --- | --- |
| Gold Accuracy / Macro-F1 | `gemini-flash-lite-latest` | **100.0%** / **1.000** (`2,777 ms`) |
| Gold Accuracy / Macro-F1 | `openai/gpt-oss-20b` (Groq) | **83.3%** / **0.767** (`1,438 ms` — 1.93× faster) |
| 3-Way Consensus / $\kappa$ | Human + Gemini + Groq | **92%** agreement · **$\kappa$ = 0.871** |
| Semantic Dedup & Leakage | TF-IDF + Char-Trigram (`0.85`) | **4.02 ms** · **2/2** leaks caught |
| Test & Build Suite | `pytest` · `eslint` · `tsc` · `next build` | **47/47** passed · **0** errors |

---

## Security

- **Tenant isolation:** Per-organization BOLA/IDOR checks on batch, API key, webhook, and payout endpoints; `SELECT ... FOR UPDATE` row lock on batch submission.
- **Webhook hardening:** SSRF protection blocking non-HTTPS, `localhost`, `.local`, loopback & private/link-local IPs; `follow_redirects=False`; dedicated HMAC secret with timestamped `t=<ts>,sha256=<sig>` headers dispatched via async `BackgroundTasks`.
- **Data safety:** SVG uploads blocked (stored XSS prevention), bounded reads (`5 MB`), CSV formula neutralization, pre-LLM PII masking, and masked annotator identities.
- **HTTP headers:** `HSTS` (production), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `X-Request-ID`, `X-Response-Time-Ms`.

---

## API Reference

```text
GET  /api/health                       Health and readiness flags
GET  /metrics                          Prometheus metrics (v0.0.4)
GET  /api/ops/llm-telemetry            Tokens, USD cost, p50/p95 latency, fallback rate
GET  /api/ops/prompts                  Prompt versions and SHA-256 hashes

POST /api/batches                      Create batch with hidden Gold items
POST /api/batches/{id}/ai-suggest      Chunked Gemini → Groq → Heuristic pre-labelling
POST /api/batches/{id}/submit          QA gate, speed trap, Stripe metering
POST /api/batches/{id}/reject          Reject batch and issue Stripe Credit Note
POST /api/batches/{id}/ai-eval         Gemini vs Groq Gold benchmark
POST /api/batches/{id}/consensus       Multi-model consensus and Cohen's Kappa
GET  /api/batches/{id}/semantic-audit  Near-duplicate and Gold leakage scan
POST /api/batches/{id}/calibration     ECE, Brier Score, risk-coverage curve
GET  /api/batches/{id}/drift           Label-shift drift (JS Divergence and PSI)
POST /api/batches/{id}/dawid-skene     Dawid-Skene EM reliability and entropy
GET  /api/batches/{id}/certificate     Public SHA-256 verification certificate
GET  /api/batches/{id}/export          Export verified dataset (csv / jsonl / json)
```

---

## Tech Stack

- **Backend:** Python 3.12/3.13, FastAPI, SQLAlchemy 2.0, Pydantic v2, Alembic, PostgreSQL (Supabase/RDS) / SQLite fallback, Stripe SDK, `httpx`
- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS 4, Lucide Icons
- **AI / ML:** Google Gemini Flash Lite, Groq (`openai/gpt-oss-20b`), custom pure-Python calibration, drift, RRF, conformal prediction, and Dawid-Skene EM modules
- **Infrastructure:** AWS EC2 (Amazon Linux 2023), `systemd`, Nginx reverse proxy, GitHub Actions CI

---

## Project Structure

```text
verilabel/
├── .github/workflows/ci.yml    Backend pytest & frontend lint/build CI
├── backend/
│   ├── alembic/                Database migrations
│   ├── app/routers/            REST routes (batches, orgs, api_keys, payouts, storage, stripe, webhooks)
│   ├── app/services/           AI/LLMOps, QA gate, Stripe, webhooks, telemetry, metrics
│   ├── scripts/eval_gemini.py  Offline LLM evaluation harness
│   └── tests/                  47 pytest unit, integration & security tests
├── frontend/
│   └── src/                    Next.js 16 App Router (/, /client, /workbench, /verify/[batchId])
├── test_datasets/              Sample CSV/JSON datasets for quick testing
└── deploy/aws/                 EC2 setup scripts, systemd units, nginx.conf, deploy.sh
```

---

## Setup

### Local Development

```bash
# Backend
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend (new terminal)
cd frontend && npm install && npm run dev
```

### Verification

```bash
cd backend && .venv/bin/pytest -q
cd frontend && npm run lint && npx tsc --noEmit && npm run build
```

### AWS EC2 Deployment (Zero Docker)

```bash
# Amazon Linux 2023
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-amazon-linux.sh | bash

# Ubuntu 22.04 / 24.04
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-server.sh | bash

# Redeploy updates
/opt/verilabel/deploy/aws/deploy.sh
```

---

## License

Copyright © 2026 Mukesh Singh (`codingsexpert`). **All Rights Reserved.**

Unauthorized copying, modification, redistribution, or deployment without prior written permission is prohibited. See [`LICENSE`](LICENSE) for details.
