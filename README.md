<div align="center">

# VeriLabel

**Quality-gated AI data labelling and metered billing platform.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-AWS_EC2-111113?style=for-the-badge&logo=amazonaws&logoColor=white)](http://3.106.138.131)
[![API Docs](https://img.shields.io/badge/OpenAPI-Swagger-009688?style=for-the-badge&logo=fastapi&logoColor=white)](http://3.106.138.131/docs)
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

## Overview

VeriLabel validates human and AI annotations against hidden Gold benchmarks before Stripe records a charge.

| State | Condition | Action |
| --- | --- | --- |
| **Verified** | Gold accuracy `>= 80%` and review time passes speed trap | Stripe meter event (`$0.50/label`), annotator payout (`$0.30/label`), `SHA-256` certificate |
| **Blocked** | Gold accuracy `< 80%` or speed trap triggered | `$0.00` billed, HMAC-SHA256 webhook dispatched |
| **Rejected** | Post-delivery client dispute | Stripe Credit Note issued, payout reversed |

---

## Links

- **App:** http://3.106.138.131
- **Client Portal:** http://3.106.138.131/client
- **Workbench:** http://3.106.138.131/workbench
- **API Docs:** http://3.106.138.131/docs
- **Observability:** [`/api/health`](http://3.106.138.131/api/health) · [`/metrics`](http://3.106.138.131/metrics) · [`/api/ops/llm-telemetry`](http://3.106.138.131/api/ops/llm-telemetry)

---

## Architecture

```mermaid
flowchart LR
    U["Client Portal / Workbench"] --> N["Nginx"]
    N --> FE["Next.js 16"]
    N --> BE["FastAPI"]
    BE --> DB[("PostgreSQL / SQLite")]
    BE --> LLM["Gemini → Groq → Heuristic"]
    LLM --> OPS["Telemetry & /metrics"]
    BE --> QA{"Gold QA + Speed Trap"}
    QA -- "PASS" --> ST["Stripe Meter + Payout"]
    QA -- "FAIL" --> BL["$0.00 Blocked"]
    ST --> WH["HMAC-SHA256 Webhook"]
    BL --> WH
```

---

## AI Engineering & LLMOps

| Component | Implementation | Source |
| --- | --- | --- |
| Multi-LLM fallback | Gemini → Groq (`openai/gpt-oss-20b`) → heuristic | [`ai_suggest.py`](backend/app/services/ai_suggest.py) |
| Safety guardrails | `<untrusted_tasks>` isolation, regex PII masking | [`ai_suggest.py`](backend/app/services/ai_suggest.py) |
| Hybrid retrieval | Word cosine + char-trigram + optional dense RRF | [`hybrid_retrieval.py`](backend/app/services/hybrid_retrieval.py) |
| Semantic QA | TF-IDF cosine dedup & Gold leakage detection | [`ai_engine.py`](backend/app/services/ai_engine.py) |
| Evals & consensus | Gold Accuracy, Macro-F1, latency, Cohen's Kappa ($\kappa$) | [`ai_engine.py`](backend/app/services/ai_engine.py) |
| Calibration & routing | ECE, Brier Score, risk-coverage optimizer ($\tau$) | [`ai_advanced.py`](backend/app/services/ai_advanced.py) |
| Drift & truth inference | JS Divergence, PSI, Dawid-Skene EM, Shannon entropy | [`ai_advanced.py`](backend/app/services/ai_advanced.py) |
| Conformal prediction | Split-conformal quantile `q_hat`, `(1 − α)` coverage sets | [`conformal.py`](backend/app/services/conformal.py) |
| Prompt registry & FinOps | Versioned prompts (`v1`/`v2`), token/cost/`p95` telemetry | [`prompt_registry.py`](backend/app/services/prompt_registry.py) · [`llm_telemetry.py`](backend/app/services/llm_telemetry.py) |

---

## Benchmarks

12-item multilingual (English + Hinglish) evaluation set:

| Metric | Target | Result |
| --- | --- | --- |
| Gold Accuracy / Macro-F1 | `gemini-flash-lite-latest` | **100.0%** / **1.000** (`2,777 ms`) |
| Gold Accuracy / Macro-F1 | `openai/gpt-oss-20b` (Groq) | **83.3%** / **0.767** (`1,438 ms`) |
| 3-Way Consensus / $\kappa$ | Human + Gemini + Groq | **92%** · **$\kappa$ = 0.871** |
| Semantic Dedup & Leakage | TF-IDF + Char-Trigram (`0.85`) | **4.02 ms** · **2/2** leaks caught |
| Test & Build Suite | `pytest` · `eslint` · `tsc` · `next build` | **47/47** passed · **0** errors |

---

## Security

- **Access control:** Per-organization BOLA/IDOR checks across batches, API keys, webhooks, and payouts; `SELECT ... FOR UPDATE` on batch submission.
- **Webhooks:** SSRF IP/host filtering, `follow_redirects=False`, dedicated HMAC secret, timestamped `t=<ts>,sha256=<sig>` signature via async `BackgroundTasks`.
- **Input/output safety:** SVG upload blocking, bounded upload reads (`5 MB`), CSV formula neutralization, pre-LLM PII masking.
- **Headers:** `HSTS` (production), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `X-Request-ID`, `X-Response-Time-Ms`.

---

## API

```text
GET  /api/health                       Health and readiness flags
GET  /metrics                          Prometheus metrics (v0.0.4)
GET  /api/ops/llm-telemetry            Tokens, USD cost, p50/p95 latency
GET  /api/ops/prompts                  Prompt versions and SHA-256 hashes

POST /api/batches                      Create batch with hidden Gold items
POST /api/batches/{id}/ai-suggest      Chunked AI pre-labelling
POST /api/batches/{id}/submit          QA gate, speed trap, Stripe metering
POST /api/batches/{id}/ai-eval         Gemini vs Groq Gold evaluation
POST /api/batches/{id}/consensus       Multi-model consensus and Kappa
GET  /api/batches/{id}/semantic-audit  Duplicate and Gold leakage scan
POST /api/batches/{id}/calibration     ECE, Brier Score, risk-coverage curve
GET  /api/batches/{id}/drift           JS Divergence and PSI drift check
POST /api/batches/{id}/dawid-skene     Dawid-Skene EM reliability and entropy
GET  /api/batches/{id}/export          Export verified data (csv / jsonl / json)
```

---

## Structure

```text
verilabel/
├── .github/workflows/ci.yml
├── backend/
│   ├── app/routers/            REST endpoints
│   ├── app/services/           AI, LLMOps, QA, Stripe, webhooks, metrics
│   └── tests/                  47 pytest tests
├── frontend/src/               Next.js 16 App Router
└── deploy/aws/                 EC2 setup scripts, systemd units, nginx.conf
```

---

## Setup

### Local

```bash
# Backend
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend
cd frontend && npm install && npm run dev
```

### Checks

```bash
cd backend && .venv/bin/pytest -q
cd frontend && npm run lint && npx tsc --noEmit && npm run build
```

### AWS EC2

```bash
# Amazon Linux 2023
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-amazon-linux.sh | bash

# Ubuntu 22.04 / 24.04
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-server.sh | bash

# Redeploy
/opt/verilabel/deploy/aws/deploy.sh
```

---

## License

Copyright © 2026 Mukesh Singh (`codingsexpert`). **All Rights Reserved.** See [`LICENSE`](LICENSE).
