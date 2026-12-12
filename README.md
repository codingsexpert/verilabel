# VeriLabel — Quality-Gated AI Data Labelling & Automated Stripe Billing

Built for the **Make It Count Hackathon** (Track 1: Usage-Based — *Data labelling paid for on quality*).

Foreign AI labs (US/EU) pay Indian data labelling teams **only for labels that pass automated quality checks**. Failed batches generate **$0.00** in Stripe usage charges, and post-delivery rejected batches automatically issue a **Stripe Credit Note** (or customer credit balance adjustment) applied toward the next invoice.

## Stack

- **Frontend:** Next.js 16 (App Router, TypeScript, Tailwind CSS) + `benjitaylor/skills` (`stageshow`) UI kit (`frontend/`)
- **Backend:** FastAPI (Python 3.13) + SQLAlchemy + Official `stripe` Python SDK (`backend/`)
- **Database:** Supabase PostgreSQL (`supabase_schema.sql`), with automatic local SQLite fallback when `DATABASE_URL` is unset

## Stripe Capabilities Used

- **Hosted Checkout (`mode=subscription`):** Onboards global AI labs onto a metered USD subscription (`$0.50 / verified label`).
- **Billing Meters (`verified_labels_submitted`):** Fires idempotent meter events (`batch_<id>_verified`) only when the hidden Gold-Set QA gate passes (`>= 80%`).
- **Invoicing & Credit Notes:** Rejected delivered batches issue Stripe Credit Notes (`credit_amount` on paid invoices / `amount` on open invoices) or customer credit balance transactions.
- **Webhooks (`/api/webhooks/stripe`):** Signature-verified (`stripe.Webhook.construct_event`) and deduplicated via the `webhook_events` table.

---

## Local Development Quickstart

### 1. Start the Backend (FastAPI on port `8000`)
```bash
cd backend
cp .env.example .env   # Add Supabase DATABASE_URL & Stripe test keys when ready
.venv/bin/uvicorn app.main:app --reload --port 8000
```
*(If `.env` is not configured yet, VeriLabel automatically uses a local SQLite database so you can explore `/client` and `/workbench` immediately.)*

### 2. Start the Frontend (Next.js on port `3000`)
```bash
cd frontend
cp .env.example .env.local
npm run dev -- --port 3000
```

Open:
- **Overview:** http://localhost:3000
- **Client Portal (US AI Lab):** http://localhost:3000/client
- **Annotator Workbench (Indian Team):** http://localhost:3000/workbench
- **FastAPI Swagger Docs:** http://localhost:8000/docs

---

## Connecting Live Supabase & Stripe Sandbox

### A. Supabase Database
1. Create a Supabase project and run [`supabase_schema.sql`](./supabase_schema.sql) in the **Supabase SQL Editor** (or let FastAPI auto-create tables on boot).
2. Copy **Project Settings → Database → Connection string (URI)** into `backend/.env` as `DATABASE_URL=...`.

### B. Stripe Test Account & Catalog Setup
1. Paste your assigned hackathon test keys into `backend/.env` (`STRIPE_SECRET_KEY=sk_test_...`) and `frontend/.env.local` (`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...`).
2. Create the Sum Meter (`verified_labels_submitted`) + USD `$0.50` metered price automatically:
   ```bash
   cd backend
   .venv/bin/python -m app.setup_stripe_catalog
   ```
   Copy the printed `STRIPE_METER_ID` and `STRIPE_METERED_PRICE_ID` into `backend/.env`.

### C. Stripe CLI Webhook Forwarding
1. Install Stripe CLI (`brew install stripe/stripe-cli/stripe`) and run `stripe login`.
2. Forward webhook events to FastAPI:
   ```bash
   stripe listen --forward-to http://localhost:8000/api/webhooks/stripe
   ```
3. Paste the printed `whsec_...` signing secret into `backend/.env` as `STRIPE_WEBHOOK_SECRET=...` and restart `uvicorn`.

### D. Complete Sandbox Verification Checklist
1. **Checkout Cancel & Success:** On `/client`, click **Subscribe via Stripe**, test canceling once (`?checkout=canceled`), then complete checkout with test card **`4242 4242 4242 4242`** (any future expiry + 3-digit CVC). Verify webhook `checkout.session.completed` sets status to **Subscription Active**.
2. **Hard-Blocked Fail Batch:** On `/workbench`, mislabel a batch and submit → verify **QA Gate Failed ($0.00)** and **0 meter events** in Stripe.
3. **Pass Batch + Meter Sync:** Label the next batch accurately and submit → verify **QA Gate Passed** and live **Meter Usage** in Stripe Dashboard.
4. **Finalize & Reject → Credit Note:** On `/client`, click **Finalize Cycle Invoice (Demo)**, then click **Reject & Credit** on the delivered batch → verify a real **Stripe Credit Note (`cn_...`)** is created and visible in both the app ledger and Stripe Dashboard.

---

## Running Tests & Checks

```bash
# Backend unit & mocked Stripe integration tests
cd backend && .venv/bin/pytest -v

# Frontend lint & production build
cd frontend && npm run lint && npm run build
```

See [DATA_LABELLING_STRIPE_PLAN.md](./DATA_LABELLING_STRIPE_PLAN.md) for the full design doc and 3-minute hackathon demo script.
