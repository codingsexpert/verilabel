<div align="center">

# VeriLabel

**Quality-gated AI data labelling & metered billing platform.**  
*Verifies human + AI annotations against hidden Gold benchmarks before Stripe bills a single cent.*

<br />

[![Live Demo](https://img.shields.io/badge/Live_Demo-AWS_EC2-111113?style=for-the-badge&logo=amazonaws&logoColor=white)](http://3.106.138.131)
[![API Docs](https://img.shields.io/badge/OpenAPI-Swagger_Docs-009688?style=for-the-badge&logo=fastapi&logoColor=white)](http://3.106.138.131/docs)
[![Tests](https://img.shields.io/badge/pytest-47%2F47_Passing-16A34A?style=for-the-badge&logo=pytest&logoColor=white)](backend/tests)
[![License](https://img.shields.io/badge/License-All_Rights_Reserved-B91C1C?style=for-the-badge)](LICENSE)

<br />

![Python](https://img.shields.io/badge/Python-3.12%2F3.13-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Billing_Meters-635BFF?style=flat-square&logo=stripe&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-Flash_Lite-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-Fallback_LLM-F55036?style=flat-square)

</div>

---

## Why VeriLabel

Most data-labelling platforms charge per label regardless of quality. **VeriLabel** enforces outcome-gated billing:

| Outcome | Trigger | Billing Action |
| --- | --- | --- |
| **Pass QA** | Gold accuracy `>= 80%` and review time exceeds anti-bot threshold | Stripe Meter event (`$0.50/label`) + Annotator payout (`$0.30/label`) + `SHA-256` certificate |
| **Fail / Bot** | Gold accuracy `< 80%` or unrealistically fast submission | Hard-blocked at **`$0.00`** + async HMAC-SHA256 webhook alert |
| **Client Reject** | Post-delivery QA dispute | Stripe Credit Note issued + annotator payout reversed |

---

## Quick Links

- **Application:** [http://3.106.138.131](http://3.106.138.131) *(public sandbox — no sign-up required)*
- **Client Portal & AI Lab:** [http://3.106.138.131/client](http://3.106.138.131/client)
- **Team Workbench:** [http://3.106.138.131/workbench](http://3.106.138.131/workbench)
- **Swagger API Docs:** [http://3.106.138.131/docs](http://3.106.138.131/docs)
- **Health & Prometheus Metrics:** [`/api/health`](http://3.106.138.131/api/health) · [`/metrics`](http://3.106.138.131/metrics) · [`/api/ops/llm-telemetry`](http://3.106.138.131/api/ops/llm-telemetry)

---

## Architecture

```mermaid
flowchart LR
    U["Client Portal / Workbench"] --> N["Nginx Reverse Proxy"]
    N --> FE["Next.js 16 Frontend"]
    N --> BE["FastAPI Backend"]
    BE --> DB[("PostgreSQL / SQLite")]
    BE --> LLM["Gemini → Groq → Heuristic"]
    LLM --> OPS["FinOps Telemetry & /metrics"]
    BE --> QA{"Gold QA Gate + Speed Trap"}
    QA -- "PASS" --> ST["Stripe Meter + Payout Ledger"]
    QA -- "FAIL" --> BL["$0.00 Hard-Blocked"]
    ST --> WH["Async HMAC-SHA256 Webhook"]
    BL --> WH
```

---

## AI Engineering & LLMOps

Built with custom, unit-tested Python modules for evaluation, reliability, and cost control:

| Area | Implementation | Source |
| --- | --- | --- |
| **Multi-LLM Resilience** | Gemini primary → Groq (`openai/gpt-oss-20b`) fallback → deterministic heuristic | [`ai_suggest.py`](backend/app/services/ai_suggest.py) |
| **Prompt & PII Guardrails** | `<untrusted_tasks>` prompt-injection isolation + regex masking (email/phone/card) | [`ai_suggest.py`](backend/app/services/ai_suggest.py) |
| **Hybrid Retrieval & Mini-RAG** | Workspace few-shot injection + Reciprocal Rank Fusion (`RRF`) across word/char vectors | [`hybrid_retrieval.py`](backend/app/services/hybrid_retrieval.py) |
| **Semantic QA Audit** | TF-IDF + char-trigram cosine similarity (`0.85`) for near-duplicates & Gold leakage | [`ai_engine.py`](backend/app/services/ai_engine.py) |
| **Model Evals & Consensus** | Side-by-side Gold Accuracy / Macro-F1 / Latency + **Cohen's Kappa ($\kappa$)** | [`ai_engine.py`](backend/app/services/ai_engine.py) |
| **Calibration & Selective Routing** | **ECE**, **Brier Score**, reliability bins, and Risk-Coverage threshold optimizer ($\tau$) | [`ai_advanced.py`](backend/app/services/ai_advanced.py) |
| **Drift & Truth Inference** | **JS Divergence / PSI** label-shift drift + **Dawid-Skene EM** + Shannon entropy | [`ai_advanced.py`](backend/app/services/ai_advanced.py) |
| **Conformal Prediction** | Split-conformal quantile `q_hat` with distribution-free `(1 − α)` coverage sets | [`conformal.py`](backend/app/services/conformal.py) |
| **LLMOps & FinOps** | Versioned prompt registry (`v1`/`v2`, SHA-256), Macro-F1 regression gate, token/`$`/`p95` telemetry | [`prompt_registry.py`](backend/app/services/prompt_registry.py) · [`llm_telemetry.py`](backend/app/services/llm_telemetry.py) |

---

## Benchmarks

Evaluated on a 12-item multilingual (English + Hinglish) sentiment/support benchmark with live Gemini and Groq APIs:

| Metric | Model / Suite | Result |
| --- | --- | --- |
| Gold Accuracy / Macro-F1 | `gemini-flash-lite-latest` | **100.0%** / **1.000** (`2,777 ms`) |
| Gold Accuracy / Macro-F1 | `openai/gpt-oss-20b` (Groq) | **83.3%** / **0.767** (`1,438 ms` — **1.93× faster**) |
| 3-Way Consensus / Kappa | Human + Gemini + Groq | **92%** agreement · **$\kappa$ = 0.871** (Gemini–Groq) |
| Semantic Dedup & Leakage | TF-IDF + Char-Trigram | **4.02 ms** · **2/2** Gold leaks caught |
| Automated Verification | `pytest` · `eslint` · `tsc` · `next build` | **47/47** tests passing · **0** errors/warnings |

---

## Security Posture

- **Tenant Isolation (BOLA/IDOR):** Strict `organization_id` enforcement across batch, API key, webhook, and payout routes; row-level `SELECT ... FOR UPDATE` lock on batch submission.
- **Webhook Hardening:** SSRF guard (`is_safe_webhook_url` blocks HTTP, `localhost`, `.local`, loopback & private/link-local IPs), `follow_redirects=False`, dedicated signing secret, and replay-safe `t=<ts>,sha256=<sig>` headers dispatched asynchronously via `BackgroundTasks`.
- **Input & Output Safety:** SVG uploads blocked to prevent stored XSS, bounded upload reads (`5 MB + 1 byte`) to prevent OOM DoS, CSV formula-injection neutralization, and PII masking prior to LLM calls.
- **Hardened HTTP Headers:** `HSTS` (production), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `X-Request-ID`, and `X-Response-Time-Ms`.

---

## Core API Endpoints

```text
GET  /api/health                       Service health & safe config readiness
GET  /metrics                          Prometheus exposition metrics (v0.0.4)
GET  /api/ops/llm-telemetry            Tokens, USD cost, p50/p95 latency & fallback rate
GET  /api/ops/prompts                  Versioned prompt templates & SHA-256 hashes

POST /api/batches                      Create batch with hidden Gold benchmarks
POST /api/batches/{id}/ai-suggest      Chunked Gemini → Groq → Heuristic pre-labelling
POST /api/batches/{id}/submit          Gold QA gate + speed trap + Stripe meter event
POST /api/batches/{id}/ai-eval         Gemini vs Groq Gold accuracy, Macro-F1 & latency
POST /api/batches/{id}/consensus       Multi-model consensus & Cohen's Kappa
GET  /api/batches/{id}/semantic-audit  Near-duplicate & Gold leakage scan
POST /api/batches/{id}/calibration     ECE, Brier Score & Risk-Coverage optimizer
GET  /api/batches/{id}/drift           Label-shift drift (JS Divergence & PSI)
POST /api/batches/{id}/dawid-skene     Dawid-Skene EM rater reliability & entropy
GET  /api/batches/{id}/export          Export verified labels (csv / jsonl / json)
```

---

## Project Layout

```text
verilabel/
├── .github/workflows/ci.yml    Automated backend + frontend CI
├── backend/
│   ├── app/routers/            REST routes (batches, orgs, api_keys, payouts, storage, stripe, webhooks)
│   ├── app/services/           AI/LLMOps, QA gate, Stripe billing, webhook dispatcher, metrics
│   └── tests/                  47 unit, integration & security tests
├── frontend/
│   └── src/                    Next.js 16 App Router (/, /client, /workbench, /verify/[batchId])
└── deploy/aws/                 Zero-Docker AWS deployment kit (systemd, nginx, setup scripts)
```

---

## Getting Started

### Local Development

```bash
# Backend
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal)
cd frontend && npm install && npm run dev
```

### Verification

```bash
cd backend && .venv/bin/pytest -q
cd frontend && npm run lint && npx tsc --noEmit && npm run build
```

### AWS EC2 Deployment (Zero Docker)

```bash
# Amazon Linux 2023 (t3.micro w/ 2 GB swap or t3.small)
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-amazon-linux.sh | bash

# Ubuntu 22.04 / 24.04
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-server.sh | bash

# Future updates
/opt/verilabel/deploy/aws/deploy.sh
```

---

## License

Copyright © 2026 **Mukesh Singh (`codingsexpert`)**. **All Rights Reserved.**

This repository is published strictly for **portfolio evaluation and hiring review**. Copying, modifying, redistributing, or deploying this codebase without prior written permission is prohibited. See [`LICENSE`](LICENSE) for full terms.
