<div align="center">

# VeriLabel

### Quality-Gated AI Data Labelling & Metered Billing Platform

**Verify label quality against hidden Gold benchmarks before Stripe bills a single cent.**

![Python](https://img.shields.io/badge/Python-3.12%2F3.13-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Billing_Meters-635BFF?style=flat-square&logo=stripe&logoColor=white)
![Gemini](https://img.shields.io/badge/Google_Gemini-Flash_Lite-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-Fallback_LLM-F55036?style=flat-square)
![AWS EC2](https://img.shields.io/badge/AWS_EC2-Amazon_Linux_2023-FF9900?style=flat-square&logo=amazonaws&logoColor=white)
![Tests](https://img.shields.io/badge/pytest-47%2F47_passing-16A34A?style=flat-square)

[**Live Demo**](http://3.106.138.131) · [**Client Portal & AI Lab**](http://3.106.138.131/client) · [**Workbench**](http://3.106.138.131/workbench) · [**API Docs (Swagger)**](http://3.106.138.131/docs)

> *Public sandbox mode is enabled so recruiters can explore every workflow immediately with zero sign-up.*

</div>

---

## Table of Contents

- [Overview](#overview)
- [System Architecture](#system-architecture)
- [Key Engineering Highlights](#key-engineering-highlights)
- [AI Engineering & LLMOps Matrix](#ai-engineering--llmops-matrix)
- [Measured Benchmarks](#measured-benchmarks)
- [Security Hardening](#security-hardening)
- [API Snapshot](#api-snapshot)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Local Development](#local-development)
- [AWS EC2 Deployment (Zero Docker)](#aws-ec2-deployment-zero-docker)

---

## Overview

Traditional data-labelling platforms bill per label even when annotators rush or submit noisy data. **VeriLabel** closes that trust gap by embedding hidden **Gold benchmark items** and an **anti-bot speed trap** inside every batch:

- **Pass QA (`>= 80%` Gold accuracy + minimum review time):** Stripe Billing Meter fires (`$0.50/label`), annotator payout ledger records (`$0.30/label`), and a tamper-evident `SHA-256` QA certificate is generated.
- **Fail QA or Bot Speed Trap:** Billing is hard-blocked (`$0.00` charged) and an HMAC-SHA256 signed webhook notifies the client pipeline.
- **Post-Delivery Rejection:** Issuing a rejection triggers a Stripe Credit Note and reverses the corresponding annotator payout.

---

## System Architecture

```mermaid
flowchart LR
    C["Client Portal (/client)"] --> API["FastAPI Backend (Nginx Proxy)"]
    API --> DB[("PostgreSQL / SQLite")]
    API --> AI["AI Pipeline: Gemini → Groq → Heuristic"]
    AI --> OBS["FinOps Telemetry & Prometheus /metrics"]
    API --> W["Workbench (/workbench) — Hidden Gold"]
    W --> QA{"Gold QA >= 80% & Speed Trap"}
    QA -- "PASS" --> S["Stripe Meter ($0.50/label) + Payout"]
    QA -- "FAIL" --> B["$0.00 Blocked"]
    S --> WH["Async HMAC-SHA256 Webhook"]
    B --> WH
```

---

## Key Engineering Highlights

- **Hidden Gold QA Gate & Anti-Bot Speed Trap:** Annotator payloads (`TaskItemAnnotatorRead`) strictly strip `is_gold` and `expected_label`. Row-level locking (`SELECT ... FOR UPDATE`) prevents concurrent double-billing race conditions.
- **Resilient Multi-LLM Pipeline:** Automatic fallback from **Gemini** → **Groq** (`openai/gpt-oss-20b`) → deterministic heuristic, wrapped in `<untrusted_tasks>` prompt-injection isolation and regex PII redaction (`[REDACTED_EMAIL]`, `[REDACTED_CARD]`, `[REDACTED_PHONE]`).
- **Interactive AI Engineering Lab:** Live UI tabs for **Gold Eval**, **Kappa Consensus**, **Semantic Dedup**, **Confusion Matrix**, **Calibration / Risk-Coverage**, **Drift (PSI)**, and **Dawid-Skene EM Jury**.
- **Production Observability & B2B APIs:** Per-org `X-API-Key` auth, async SSRF-safe HMAC-SHA256 outbound webhooks, CSV/JSONL/JSON export, public verification certificates (`/verify/[batchId]`), FinOps token/cost telemetry, and Prometheus `/metrics`.

---

## AI Engineering & LLMOps Matrix

| Capability | Method / Algorithm | Module |
| --- | --- | --- |
| **Multi-LLM Fallback** | Gemini → Groq → Heuristic routing with chunked pre-labelling | `backend/app/services/ai_suggest.py` |
| **Prompt Injection & PII Guards** | `<untrusted_tasks>` sandboxing + regex PII masking | `backend/app/services/ai_suggest.py` |
| **Dynamic Few-Shot (Mini-RAG)** | Retrieves PII-safe verified workspace examples | `backend/app/services/ai_engine.py` |
| **Hybrid Retrieval (RRF)** | Word cosine + char-trigram + optional dense ranking via `Σ 1/(k+r)` | `backend/app/services/hybrid_retrieval.py` |
| **Semantic Dedup & Gold Leakage** | TF-IDF + char-trigram cosine similarity (`0.85` threshold) | `backend/app/services/ai_engine.py` |
| **Gold Eval Benchmark** | Side-by-side Accuracy %, Macro-F1, Latency (ms) | `backend/app/services/ai_engine.py` |
| **Multi-Model Consensus** | Human + Gemini + Groq 3-way agreement & **Cohen's Kappa ($\kappa$)** | `backend/app/services/ai_engine.py` |
| **Confidence Calibration** | **ECE**, **Brier Score**, and reliability buckets | `backend/app/services/ai_advanced.py` |
| **Selective Classification** | Risk-coverage optimizer for max-coverage safe threshold ($\tau$) | `backend/app/services/ai_advanced.py` |
| **Dataset Drift Detection** | **Jensen-Shannon Divergence** & **PSI** vs historical batches | `backend/app/services/ai_advanced.py` |
| **Truth Inference & Entropy** | **Dawid-Skene EM** latent rater reliability + normalized Shannon entropy | `backend/app/services/ai_advanced.py` |
| **Conformal Prediction Sets** | Split-conformal quantile `q_hat` with `(1 − α)` coverage guarantee | `backend/app/services/conformal.py` |
| **Prompt Registry & CI Gate** | Versioned templates (`v1`/`v2`, SHA-256) + Macro-F1 regression check | `backend/app/services/prompt_registry.py` |
| **LLM FinOps Telemetry** | Token usage, USD cost, `p50`/`p95` latency, fallback rate | `backend/app/services/llm_telemetry.py` |

---

## Measured Benchmarks

Measured on a 12-item multilingual (English + Hinglish) sentiment/support evaluation set using live Gemini and Groq APIs:

| Metric | Model / Method | Observed Result |
| --- | --- | --- |
| **Gold Benchmark Accuracy** | `gemini-flash-lite-latest` | **100.0%** (Macro-F1: **1.000**, **2,777 ms**) |
| **Gold Benchmark Accuracy (Fallback)** | `openai/gpt-oss-20b` (Groq) | **83.3%** (Macro-F1: **0.767**, **1,438 ms** — **1.93× faster**) |
| **3-Way Consensus Agreement** | Human + Gemini + Groq | **92%** (`Human–Gemini: 100%`, `Human–Groq: 92%`) |
| **Cohen's Kappa ($\kappa$)** | Gemini–Groq / Human–Jury | **0.871** / **1.000** |
| **Semantic Dedup & Gold Leakage** | TF-IDF + Char-Trigram (`0.85`) | **4.02 ms**, **8.3%** dedup savings, **2/2** leaks caught |
| **Automated QA & Build Suite** | `pytest` + `eslint` + `tsc` + `next build` | **47/47** backend tests passing, **0** lint/TS errors |

---

## Security Hardening

| Threat Vector | Mitigation Implemented |
| --- | --- |
| **BOLA / IDOR (Cross-Tenant)** | Strict `organization_id` ownership checks on batch, API key, webhook, and payout endpoints |
| **SSRF (Outbound Webhooks)** | `is_safe_webhook_url()` blocks HTTP, `localhost`, `.local`, loopback & private/link-local IPs; `follow_redirects=False` |
| **Webhook Replay & Secret Reuse** | Dedicated `OUTBOUND_WEBHOOK_SECRET` with `t=<ts>,sha256=<sig>` replay-safe headers via `BackgroundTasks` |
| **Stored XSS & Upload OOM** | SVG uploads blocked (PNG/JPG/WEBP only) + bounded stream read (`5 MB + 1 byte`) |
| **CSV Formula Injection** | Neutralizes leading `=`, `+`, `-`, `@`, `\t`, `\r` in CSV exports |
| **PII & Secret Exposure** | Regex PII masking before LLM calls, masked annotator identities, `has_strong_secrets` readiness check |
| **Hardened HTTP Headers** | `HSTS` (prod), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `X-Request-ID`, `X-Response-Time-Ms` |

---

## API Snapshot

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health & safe config readiness flags |
| `GET` | `/metrics` | Prometheus text-format HTTP & LLM metrics |
| `GET` | `/api/ops/llm-telemetry` | Live FinOps token, USD cost, `p50`/`p95` latency & fallback stats |
| `GET` | `/api/ops/prompts` | Registered prompt versions & SHA-256 hashes |
| `POST` | `/api/batches` | Create batch with hidden Gold benchmarks |
| `POST` | `/api/batches/{id}/ai-suggest` | Chunked Gemini → Groq → Heuristic pre-labelling |
| `POST` | `/api/batches/{id}/submit` | Enforce Gold QA + speed trap & trigger Stripe metering |
| `POST` | `/api/batches/{id}/ai-eval` | Side-by-side Gemini vs Groq Gold benchmark |
| `POST` | `/api/batches/{id}/consensus` | Multi-model consensus & Cohen's Kappa ($\kappa$) |
| `GET` | `/api/batches/{id}/semantic-audit` | Near-duplicate & Gold leakage detection |
| `POST` | `/api/batches/{id}/calibration` | ECE, Brier Score & Risk-Coverage optimizer |
| `GET` | `/api/batches/{id}/drift` | Label-shift drift detection (JS Divergence & PSI) |
| `POST` | `/api/batches/{id}/dawid-skene` | Dawid-Skene EM latent rater reliability & entropy |
| `GET` | `/api/batches/{id}/export` | Verified dataset export (`csv`, `jsonl`, `json`) |

Full interactive OpenAPI documentation is available at `/docs`.

---

## Tech Stack

- **Backend:** Python 3.12/3.13, FastAPI, SQLAlchemy 2.0, Pydantic v2, PostgreSQL (Supabase/RDS) / SQLite fallback, Stripe Python SDK, `httpx`
- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS 4, Lucide Icons
- **AI / ML:** Google Gemini Flash Lite, Groq (`openai/gpt-oss-20b`), custom pure-Python calibration, drift, RRF, conformal prediction & Dawid-Skene EM modules
- **Infrastructure:** AWS EC2 (Amazon Linux 2023), `systemd`, Nginx reverse proxy, GitHub Actions CI

---

## Project Structure

```text
├── .github/workflows/ci.yml      # Automated backend + frontend CI
├── backend/
│   ├── app/
│   │   ├── routers/              # auth, orgs, batches, api_keys, payouts, storage, stripe, webhooks
│   │   └── services/             # ai_suggest, ai_engine, ai_advanced, conformal, hybrid_retrieval,
│   │                             # llm_telemetry, prompt_registry, metrics, qa_gate, stripe, webhook_dispatch
│   ├── alembic/                  # Database migrations
│   ├── scripts/eval_gemini.py    # Offline LLM evaluation harness
│   └── tests/                    # 47 pytest unit, integration & security tests
├── deploy/aws/                   # Zero-Docker AWS EC2 kit (setup-amazon-linux.sh, setup-server.sh,
│                                 # deploy.sh, systemd units, nginx.conf, env.aws.example)
├── frontend/
│   └── src/
│       ├── app/                  # /, /client, /workbench, /verify/[batchId]
│       ├── components/client/    # AiLabPanel, BillingLedgerPanel, CreateBatchModal, DeveloperApiPanel
│       └── lib/api.ts            # Typed API client
└── test_datasets/                # Sample CSV/JSON datasets
```

---

## Local Development

```bash
# Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

### Verification

```bash
# Backend test suite (47 tests)
cd backend && .venv/bin/pytest -q

# Frontend lint, typecheck & production build
cd frontend && npm run lint && npx tsc --noEmit && npm run build
```

---

## AWS EC2 Deployment (Zero Docker)

Run on a fresh **Amazon Linux 2023** instance (`t3.micro` with 2 GB swap or `t3.small`):

```bash
curl -fsSL https://raw.githubusercontent.com/codingsexpert/verilabel/main/deploy/aws/setup-amazon-linux.sh | bash
```

For Ubuntu 22.04/24.04 instances, use `deploy/aws/setup-server.sh`. For future updates:

```bash
/opt/verilabel/deploy/aws/deploy.sh
```

See [`deploy/aws/README.md`](deploy/aws/README.md) for optional API keys (`DATABASE_URL`, `GEMINI_API_KEY`, `GROQ_API_KEY`) and free HTTPS via Certbot.
