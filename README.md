# VeriLabel — Quality-Gated AI Data Labelling & Metered Billing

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
- **B2B Integrations:** Per-org `X-API-Key` authentication, HMAC-SHA256 signed outbound webhooks (`webhook.test`, `batch.verified`, `batch.qa_failed`), Stripe Billing Meters + Credit Notes, and public QA certificates (`/verify/[batchId]`).

## Measured Benchmarks & Metrics

Measured on a 12-item multilingual (English + Hinglish) sentiment/support evaluation set using live Gemini and Groq APIs:

| Metric / Component | Model / Method | Observed Result |
| --- | --- | --- |
| **Gold Benchmark Accuracy** | `gemini-flash-lite-latest` | **100.0%** (Macro-F1: **1.000**, **2,777 ms** batch) |
| **Gold Benchmark Accuracy (Fallback)** | `openai/gpt-oss-20b` (Groq) | **83.3%** (Macro-F1: **0.767**, **1,438 ms** batch — **1.93× faster**) |
| **Multi-Model Consensus (3-Way)** | Human + Gemini + Groq | **92%** agreement (`Human–Gemini: 100%`, `Human–Groq: 92%`) |
| **Cohen's Kappa ($\kappa$)** | Gemini vs Groq / Human vs Jury | **0.871** (Gemini–Groq) / **1.000** (Human–Jury) |
| **Semantic Dedup & Gold Leakage** | TF-IDF + Char-Trigram Cosine (`0.85`) | **4.02 ms** latency, **8.3%** dedup savings, **2/2** Gold leaks caught |
| **Automated Test & Build Suite** | `pytest` + `eslint` + `next build` | **25/25** backend tests passing, **0** lint/TypeScript errors |

## Tech Stack

- **Backend:** FastAPI, SQLAlchemy 2.0, Pydantic v2, PostgreSQL (Supabase) / SQLite, Stripe Python SDK, `httpx`, Resend (Email OTP)
- **Frontend:** Next.js 16 (App Router, Turbopack), TypeScript, Tailwind CSS, Lucide Icons
- **Deployment:** Vercel (Frontend + Serverless FastAPI Backend)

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
