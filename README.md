# VeriLabel — Quality-Gated AI Data Labelling & Metered Billing

![Python](https://img.shields.io/badge/Python-3.13-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Billing_Meters-635BFF?style=flat-square&logo=stripe&logoColor=white)
![Gemini](https://img.shields.io/badge/Google_Gemini-Flash_Lite-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-Fallback_LLM-F55036?style=flat-square)
![Vercel](https://img.shields.io/badge/Vercel-Deployed-000000?style=flat-square&logo=vercel&logoColor=white)

VeriLabel is a B2B human-in-the-loop (HITL) AI data labelling platform that **verifies label quality against hidden Gold benchmarks before Stripe bills a cent**.

```mermaid
flowchart LR
    C[Client Uploads CSV/JSON + Hidden Gold] --> DB[(PostgreSQL / SQLite)]
    DB --> AI[Chunked AI Pre-Label: Gemini -> Groq Fallback]
    AI --> W[Workbench: Active Learning + Guidelines]
    W --> QA{Gold QA >= 80% & Anti-Bot Speed Trap}
    QA -- Pass --> S[Stripe Meter Event $0.50/label]
    QA -- Fail --> B[$0.00 Blocked + Credit Note]
    S --> WH[HMAC-SHA256 Outbound Webhook]
```

## Core Engineering Highlights

- **Hidden Gold QA Gate & Anti-Bot Speed Trap:** Annotator views (`TaskItemAnnotatorRead`) strictly omit `is_gold` and `expected_label`. Batches require `>= 80%` Gold accuracy and must exceed minimum human review time (`0.8s/item` manual, `0.35s/item` AI-assisted) before Stripe meters a single cent.
- **Resilient Multi-LLM Pipeline (Gemini + Groq Fallback):** Supports chunked AI pre-labelling (`offset`/`limit` with live progress), PII redaction (`[REDACTED_EMAIL]`, `[REDACTED_CARD]`, `[REDACTED_PHONE]`), `<untrusted_tasks>` prompt-injection isolation, client labelling guidelines, and automatic fallback from Gemini to Groq (`openai/gpt-oss-20b`) to deterministic heuristics.
- **AI Engineering Lab:**
  - **Gold Eval Benchmark:** Side-by-side Gemini vs Groq evaluation on hidden Gold items (Accuracy %, Macro-F1, Latency ms).
  - **Multi-Model Consensus Jury:** Cross-checks human labels against Gemini + Groq with **Cohen's Kappa ($\kappa$)** inter-rater agreement.
  - **Semantic Audit (Embeddings):** TF-IDF + char-trigram cosine similarity detects near-duplicate task clusters and Gold benchmark leakage.
  - **Dynamic Few-Shot (Mini-RAG) & Active Learning:** Retrieves PII-safe verified examples from workspace history and sorts Workbench items by `uncertainty_score` (`Hardest First`) with bulk Fast-Track accept.
  - **Analytics & QA Leaderboard:** Class label distribution, Gold Confusion Matrix, and anonymized annotator reputation tiers (`Principal QA`, `Senior Reviewer`, `Verified`).
- **B2B Integrations & Security Hardening:** Per-org `X-API-Key` authentication, strict multi-tenant RBAC/BOLA protection across batch, API-key, webhook, and payout endpoints, SSRF-protected async HMAC-SHA256 outbound webhooks (`t=<ts>,sha256=<sig>`, no redirects, dedicated secret), SVG XSS block + bounded uploads, CSV formula-injection neutralization, PII masking, baseline security headers (`HSTS`, `Permissions-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `X-Request-ID`, `X-Response-Time-Ms`), Stripe Billing Meters + Credit Notes, and public QA certificates (`/verify/[batchId]`).
- **Advanced AI Engineering & LLMOps:** Confidence Calibration (`ECE`, `Brier Score`, reliability buckets), Selective Classification (`risk-coverage` optimizer), Dataset Drift Detection (`JS Divergence` & `PSI`), Shannon Entropy & **Dawid-Skene EM** truth inference, Split Conformal Prediction sets, Hybrid Retrieval with Reciprocal Rank Fusion (`RRF`), Versioned Prompt Registry with Macro-F1 regression gate, LLM FinOps token/cost telemetry (`/api/ops/llm-telemetry`), and Prometheus `/metrics`.

## Measured Benchmarks & Metrics

Measured on a 12-item multilingual (English + Hinglish) sentiment/support evaluation set using live Gemini and Groq APIs:

| Metric / Component | Model / Method | Observed Result |
| --- | --- | --- |
| **Gold Benchmark Accuracy** | `gemini-flash-lite-latest` | **100.0%** (Macro-F1: **1.000**, **2,777 ms** batch) |
| **Gold Benchmark Accuracy (Fallback)** | `openai/gpt-oss-20b` (Groq) | **83.3%** (Macro-F1: **0.767**, **1,438 ms** batch — **1.93× faster**) |
| **Multi-Model Consensus (3-Way)** | Human + Gemini + Groq | **92%** agreement (`Human–Gemini: 100%`, `Human–Groq: 92%`) |
| **Cohen's Kappa ($\kappa$)** | Gemini vs Groq / Human vs Jury | **0.871** (Gemini–Groq) / **1.000** (Human–Jury) |
| **Semantic Dedup & Gold Leakage** | TF-IDF + Char-Trigram Cosine (`0.85`) | **4.02 ms** latency, **8.3%** dedup savings, **2/2** Gold leaks caught |
| **Automated Test & Build Suite** | `pytest` + `eslint` + `next build` | **47/47** backend tests passing, **0** lint errors/warnings, **0** TypeScript errors |

## Tech Stack

- **Backend:** FastAPI, SQLAlchemy 2.0, Pydantic v2, PostgreSQL (Supabase) / SQLite, Stripe Python SDK, `httpx`, Resend (Email OTP)
- **Frontend:** Next.js 16 (App Router, Turbopack), TypeScript, Tailwind CSS, Lucide Icons
- **Deployment:** Vercel (Frontend + Serverless FastAPI Backend)

## Project Structure

```text
├── .github/workflows/ci.yml      # Automated backend + frontend CI
├── backend/
│   ├── api/                      # Vercel serverless FastAPI entrypoint
│   ├── app/
│   │   ├── routers/              # auth, orgs, batches, billing, payouts, api_keys
│   │   └── services/             # ai_suggest (Gemini/Groq), ai_engine, qa_gate, stripe, webhook_dispatch
│   ├── alembic/                  # Database migrations
│   ├── scripts/eval_gemini.py    # Offline LLM eval script
│   └── tests/                    # Pytest integration, security & QA suite (47 tests)
├── deploy/aws/                   # Zero-Docker AWS EC2/Lightsail (systemd + nginx + deploy.sh)
├── frontend/
│   └── src/
│       ├── app/                  # /, /login, /client, /workbench, /verify/[batchId]
│       ├── components/client/    # AiLabPanel, BillingLedgerPanel, CreateBatchModal, DeveloperApiPanel
│       └── lib/api.ts            # Typed API client & Supabase auth helpers
├── test_datasets/                # Sample CSV/JSON datasets for quick testing
└── supabase_schema.sql           # Reference PostgreSQL schema
```

## Local Development

```bash
# Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend
cd frontend
npm install
npm run dev
```

## Verification

```bash
# Backend test suite
cd backend && .venv/bin/pytest -q

# Frontend lint & production build
cd frontend && npm run lint && npm run build
```
