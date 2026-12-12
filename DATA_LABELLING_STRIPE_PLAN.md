
# VeriLabel — Quality-Gated AI Data Labelling & Automated Stripe Billing

> **Hackathon Track:** Make It Count — Track 1: Usage-Based  
> **Problem Statement:** *Data labelling paid for on quality* (Page 4)  
> **Stack:** **Next.js (Frontend) + FastAPI / Python (Backend) + Supabase PostgreSQL (DB) + Stripe Python SDK**  
> **Core Promise:** Foreign AI labs pay an Indian data labelling team **only for labels that pass quality checks**. Failed batches generate **$0** in usage charges, and rejected post-delivery batches automatically issue a **Stripe Credit Note** applied toward the next invoice.

---

## 1. Problem, Customer & Winning Strategy

### 1.1 The Real-World Problem
AI labs in the US/EU outsource data labelling (RLHF ranking, sentiment/intent tagging, bounding boxes) to vendors in India, but currently pay for **every label delivered**—even when 20–40% of labels fail internal QA and get thrown away.

### 1.2 Target Customer & Pricing (Global Cross-Border B2B)
- **Vendor (Us):** Indian Data Labelling Team (*VeriLabel India*).
- **Customer (Buyer):** Foreign AI Lab (e.g., *NovaVoice AI, San Francisco, USA*).
- **Currency & Pricing:** **USD** — Metered recurring subscription at **$0.50 per verified label**.

### 1.3 Hard Trust Mechanism (Why Judges Will Love It)
Instead of just a manual "Reject" button, the platform enforces two **unbreakable software rules**:
1. **Automated Gold-Set Quality Gate (Pre-Billing):**
   - Every batch includes hidden **Gold / Benchmark items** whose true answers are locked by the client at creation/upload time.
   - When the Indian annotator submits a batch, the FastAPI backend evaluates accuracy on the hidden gold items:
     - **Pass (Gold accuracy ≥ 80%):** Only the verified labels are billed via **Stripe Billing Meter Events**.
     - **Fail (Gold accuracy < 80%):** The software **hard-blocks billing** — **0 meter events** are sent to Stripe.
2. **Post-Delivery Audit → Auto Stripe Credit Note:**
   - If a delivered/invoiced batch later fails the client's human QA audit, rejecting that batch automatically triggers a **Stripe Credit Note** (`stripe.CreditNote.create`) so the rejected amount is credited on the customer's next invoice.

### 1.4 Hackathon Rules Compliance Checklist
- [x] **Non-domestic customer:** US/EU AI lab paying in USD (no Indian domestic UPI/kirana flow).
- [x] **Supported Indian-account Stripe products only:** Billing Meters, Metered Subscriptions, Hosted Checkout, Invoicing, Credit Notes, Webhooks. *(Avoids Link, Radar rules, Shared Payment Tokens, Issuing/Treasury, and multi-seller Connect payouts.)*
- [x] **2+ Stripe products working together:** Checkout + Billing Meters + Invoicing + Credit Notes + Webhooks.
- [x] **Visible webhook effect:** Webhook events (`checkout.session.completed`, `invoice.finalized`, `invoice.paid`, `credit_note.created`) update Supabase tables and reflect live in the UI ledger.

---

## 2. Tech Stack & Project Structure

| Layer | Choice | Why |
| :--- | :--- | :--- |
| **Frontend** | **Next.js (App Router + TypeScript) + Tailwind + shadcn/ui** | Clean Client Portal & Annotator Workbench UI (`localhost:3000`). |
| **Backend** | **FastAPI (Python 3.11+) + Pydantic** | Clean REST APIs, Python QA/scoring logic, official `stripe` Python SDK (`localhost:8000`). |
| **Database** | **Supabase (PostgreSQL)** | Cloud Postgres DB with live Dashboard table viewer + optional Supabase Storage for images/audio. |
| **DB Access** | **SQLAlchemy / `psycopg` (or `supabase-py`)** | Reliable transactions and primary-key idempotency for Stripe webhooks. |
| **Payments** | **Official `stripe` Python SDK + Stripe CLI** | Hosted Checkout, Billing Meter Events, Invoices, Credit Notes, and Webhook verification. |

### Proposed Monorepo Structure
```text
verilabel/
├── backend/                         # FastAPI + Python + Stripe SDK
│   ├── app/
│   │   ├── main.py                  # FastAPI app, CORSMiddleware, router registration
│   │   ├── config.py                # Env settings (Pydantic BaseSettings)
│   │   ├── db.py                    # Supabase PostgreSQL connection (SQLAlchemy / psycopg)
│   │   ├── models.py                # DB models (Organization, Batch, TaskItem, CreditNote, WebhookEvent)
│   │   ├── stripe_client.py         # Stripe API key setup & helper functions
│   │   └── routers/
│   │       ├── orgs.py              # Create/fetch AI Lab org + map stripe_customer_id
│   │       ├── checkout.py          # POST /api/stripe/checkout, GET /api/stripe/billing-summary
│   │       ├── batches.py           # Create batch, submit labels (QA Gate + Meter), reject (Credit Note)
│   │       └── webhooks.py          # POST /api/webhooks/stripe (signature verify + idempotency)
│   ├── seed.py                      # Seed sample US AI lab + batches with hidden gold items
│   ├── requirements.txt             # fastapi, uvicorn, stripe, sqlalchemy, psycopg[binary], pydantic-settings, python-dotenv
│   └── .env                         # NEVER commit!
│
├── frontend/                        # Next.js + TypeScript + Tailwind
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx             # Landing + 1-click Role Switcher (Client Portal vs Annotator Workbench)
│   │   │   ├── client/page.tsx      # US AI Lab Portal (Subscribe, Create Batch, QA Audit/Reject, Stripe Ledger)
│   │   │   └── workbench/page.tsx   # Indian Labelling Team UI (Label items, Submit -> Instant QA Gate)
│   │   └── lib/api.ts               # Typed fetch wrapper calling FastAPI (NEXT_PUBLIC_API_URL)
│   └── .env.local                   # NEXT_PUBLIC_API_URL, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
│
├── supabase_schema.sql              # SQL to create tables in Supabase SQL Editor
└── .gitignore                       # Ignores .env, .env.local, venv/, node_modules/
```

---

## 3. Supabase Database Schema (`supabase_schema.sql`)

Run this directly in **Supabase Dashboard → SQL Editor** (or via migration):

```sql
-- 1. Client Organizations (Foreign AI Labs)
CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  country TEXT NOT NULL DEFAULT 'US',
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT,
  subscription_status TEXT NOT NULL DEFAULT 'inactive', -- inactive | active | canceled | past_due
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Labelling Batches
CREATE TABLE batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  data_type TEXT NOT NULL DEFAULT 'text_classification', -- text_classification | rlhf_ranking
  status TEXT NOT NULL DEFAULT 'pending', -- pending | qa_failed_blocked | verified_billed | client_rejected_credited
  total_items INT NOT NULL DEFAULT 0,
  gold_items_count INT NOT NULL DEFAULT 0,
  gold_passed_count INT NOT NULL DEFAULT 0,
  billable_count INT NOT NULL DEFAULT 0,
  stripe_meter_event_id TEXT,
  stripe_invoice_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  audited_at TIMESTAMPTZ
);

-- 3. Individual Labelling Tasks inside a Batch
CREATE TABLE task_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL,
  options JSONB NOT NULL,          -- e.g. ["Positive", "Negative", "Neutral"]
  is_gold BOOLEAN NOT NULL DEFAULT false, -- NEVER send to Annotator UI!
  expected_label TEXT,             -- Set only when is_gold = true
  submitted_label TEXT
);

-- 4. Credit Notes Issued for Rejected Batches
CREATE TABLE credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  stripe_credit_note_id TEXT NOT NULL UNIQUE,
  stripe_invoice_id TEXT,
  amount_cents INT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Stripe Webhook Idempotency Table (Prevents double-processing duplicate webhooks)
CREATE TABLE webhook_events (
  id TEXT PRIMARY KEY,             -- Stripe event.id (e.g. evt_...)
  event_type TEXT NOT NULL,
  summary TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 4. Step-by-Step Stripe Setup & FastAPI Integration

### Step 4.1: Stripe Dashboard Setup (Assigned Testing Environment)
1. Log into the **Stripe Dashboard** and select your **assigned hackathon testing account**.
2. **Create a Billing Meter:**
   - Go to **Billing → Meters → Create meter**.
   - **Display Name:** `Verified Labels`
   - **Event Name:** `verified_labels_submitted` *(exact string used in FastAPI)*
   - **Aggregation Formula:** **Sum** (`sum`).
3. **Create a Product & Metered Price:**
   - Go to **Product Catalog → Add product**.
   - **Name:** `VeriLabel Quality-Gated Labelling`
   - **Pricing Model:** **Recurring** (Monthly), **Usage-based (Metered)**, Currency: **USD**, Price: **$0.50 per unit**.
   - **Link Meter:** Attach the `Verified Labels` (`verified_labels_submitted`) sum meter.
   - Copy the **`price_...`** ID and **`mtr_...`** Meter ID.
4. **Collect Keys (Test Mode):**
   - `STRIPE_SECRET_KEY=sk_test_...` *(Backend only!)*
   - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...` *(Frontend only!)*
   - `STRIPE_WEBHOOK_SECRET=whsec_...` *(Backend only!)*

### Step 4.2: Environment Variables
**`backend/.env`** *(never commit!)*:
```env
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
STRIPE_METERED_PRICE_ID="price_..."
STRIPE_METER_ID="mtr_..."
STRIPE_METER_EVENT_NAME="verified_labels_submitted"
FRONTEND_URL="http://localhost:3000"
```

**`frontend/.env.local`**:
```env
NEXT_PUBLIC_API_URL="http://localhost:8000"
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="pk_test_..."
```

### Step 4.3: FastAPI + CORS Setup (`backend/app/main.py`)
```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings

app = FastAPI(title="VeriLabel API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

### Step 4.4: Map App Organization ↔ Stripe Customer
When a foreign AI lab creates/initializes its workspace in FastAPI:
```python
import stripe

customer = stripe.Customer.create(
    name=org.name,
    email=org.email,
    metadata={"org_id": str(org.id), "country": org.country},
)
# Save customer.id -> organizations.stripe_customer_id in Supabase
```

### Step 4.5: Hosted Checkout Flow (`POST /api/stripe/checkout`)
- Price ID stays strictly on the server (`settings.STRIPE_METERED_PRICE_ID`):
```python
session = stripe.checkout.Session.create(
    customer=org.stripe_customer_id,
    mode="subscription",
    line_items=[{"price": settings.STRIPE_METERED_PRICE_ID}],
    success_url=f"{settings.FRONTEND_URL}/client?checkout=success&session_id={{CHECKOUT_SESSION_ID}}",
    cancel_url=f"{settings.FRONTEND_URL}/client?checkout=canceled",
)
return {"checkout_url": session.url}
```
- Test **both** success (`4242 4242 4242 4242`, future expiry, any 3-digit CVC) **and** cancel/failure path.

### Step 4.6: Quality-Gated Usage Metering (`POST /api/batches/{batch_id}/submit`)
1. Annotator submits labels (FastAPI strips `is_gold` & `expected_label` when serving tasks to `/workbench`).
2. FastAPI checks all items with `is_gold == True`:
   - `accuracy = gold_passed_count / gold_items_count`
3. **If `accuracy < 0.80` (Quality Gate Failed):**
   - Update batch in Supabase: `status = "qa_failed_blocked"`, `billable_count = 0`.
   - **Do NOT call Stripe.** Return audit breakdown showing `$0.00` billed.
4. **If `accuracy >= 0.80` (Quality Gate Passed):**
   - `billable_count = len([item for item in items if not item.is_gold])`
   - Send **Stripe Billing Meter Event** with unique `identifier`:
     ```python
     import time

     meter_identifier = f"batch_{batch.id}_verified"
     stripe.billing.MeterEvent.create(
         event_name=settings.STRIPE_METER_EVENT_NAME,
         payload={
             "stripe_customer_id": org.stripe_customer_id,
             "value": str(billable_count),
         },
         identifier=meter_identifier,
         timestamp=int(time.time()),
     )
     ```
   - Save `status = "verified_billed"`, `stripe_meter_event_id = meter_identifier` in Supabase.
   - Fetch live meter summaries (`stripe.billing.Meter.list_event_summaries`) & upcoming invoice preview (`stripe.Invoice.create_preview(customer=org.stripe_customer_id)`) in `/api/stripe/billing-summary`.

### Step 4.7: Post-Delivery Rejection → Auto Stripe Credit Note (`POST /api/batches/{batch_id}/reject`)
> **Important Stripe API Rule:**  
> `stripe.CreditNote.create` only works on a **finalized (`open` or `paid`) Stripe Invoice**, not an unfinalized upcoming invoice.  
> For a clean live hackathon demo:
> 1. Provide a **"Close & Finalize Cycle Invoice"** button in the Client Portal (`POST /api/stripe/finalize-demo-invoice`) that creates/finalizes an invoice for the current billed labels (or uses Stripe Test Clocks to advance the billing cycle).
> 2. When the client clicks **"Reject Batch"** on an invoiced batch:
>    ```python
>    credit_amount_cents = batch.billable_count * 50  # $0.50 per label in cents
>    credit_note = stripe.CreditNote.create(
>        invoice=batch.stripe_invoice_id,
>        reason="product_unsatisfactory",
>        credit_amount=credit_amount_cents,
>        memo=f"QA Audit Rejection for Batch: {batch.title}",
>        metadata={"batch_id": str(batch.id), "org_id": str(org.id)},
>    )
>    ```
>    Using `credit_amount` converts the rejected batch directly into **customer credit applied automatically to the next invoice**.
> 3. **Fallback if rejected before cycle finalization:** Call `stripe.Customer.create_balance_transaction(org.stripe_customer_id, amount=-credit_amount_cents, currency="usd", description=...)` so the credit still deducts automatically from the next invoice!

### Step 4.8: Webhook Handler (`POST /api/webhooks/stripe`)
> **Note:** In FastAPI, read raw bytes using `await request.body()` (do NOT parse as JSON before verifying signature!).

```python
from fastapi import APIRouter, Request, Header, HTTPException
import stripe

@router.post("/api/webhooks/stripe")
async def stripe_webhook(request: Request, stripe_signature: str = Header(None)):
    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(
            payload=payload,
            sig_header=stripe_signature,
            secret=settings.STRIPE_WEBHOOK_SECRET,
        )
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook signature")

    # 1. Idempotency check in Supabase webhook_events table
    if db_event_exists(event["id"]):
        return {"received": True, "duplicate": True}

    # 2. Handle events
    event_type = event["type"]
    data_obj = event["data"]["object"]

    if event_type == "checkout.session.completed":
        # Update org.subscription_status = 'active', save subscription ID
        pass
    elif event_type in ("invoice.finalized", "invoice.paid"):
        # Link stripe_invoice_id to verified_billed batches & sync invoice ledger
        pass
    elif event_type == "credit_note.created":
        # Record/confirm credit_notes row in Supabase
        pass
    elif event_type in ("invoice.payment_failed", "customer.subscription.deleted"):
        # Update org.subscription_status so Client Portal shows alert
        pass

    # 3. Record event.id in webhook_events
    save_webhook_event(event["id"], event_type)
    return {"received": True}
```

---

## 5. Step-by-Step Build Execution Plan

When ready to build, execute in this order:

1. **Phase 1 — Setup Supabase & Environments:**
   - Create Supabase project → run `supabase_schema.sql` in SQL Editor.
   - Set up Python virtual environment (`uv venv` / `python -m venv .venv`) in `backend/` and install `fastapi`, `uvicorn`, `stripe`, `sqlalchemy`, `psycopg[binary]`, `pydantic-settings`, `python-dotenv`.
   - Scaffold Next.js + Tailwind + shadcn/ui in `frontend/`.
2. **Phase 2 — Seed Realistic Demo Data (`backend/seed.py`):**
   - Seed 1 foreign AI lab (*NovaVoice AI, San Francisco*) and 3 labelling batches (*Hindi Voice Intent Classification*, *Multilingual RLHF Safety Ranking*, *Support Ticket Sentiment*) with 2 hidden Gold items per batch.
3. **Phase 3 — FastAPI + Stripe Integration:**
   - Implement `orgs.py`, `checkout.py`, `batches.py`, `webhooks.py`.
   - Test endpoints cleanly via FastAPI `/docs` (Swagger UI).
4. **Phase 4 — Client Portal (`frontend/src/app/client/page.tsx`):**
   - Subscription status + Hosted Checkout button (handles `?checkout=success` & `?checkout=canceled`).
   - Create Batch form (lets client add items & set hidden Gold answers).
   - Delivered Batches Audit table with **Reject & Issue Credit Note** action.
   - **Live Stripe Billing Panel:** Meter Usage Count, Upcoming Invoice Preview, Finalized Invoices, Issued Credit Notes, and Live Webhook Log.
5. **Phase 5 — Annotator Workbench (`frontend/src/app/workbench/page.tsx`):**
   - Pending batch queue (never exposes `is_gold` or `expected_label`).
   - Rapid one-click tagging UI.
   - Instant **Gold QA Gate Result** banner after submit (`Passed & Metered` vs `Blocked — $0 Billed`).
6. **Phase 6 — End-to-End Verification:**
   - Run FastAPI: `uvicorn app.main:app --reload --port 8000`
   - Run Frontend: `npm run dev` (port `3000`)
   - Run Stripe CLI: `stripe listen --forward-to http://localhost:8000/api/webhooks/stripe`
   - Verify:
     1. Checkout cancel flow → Checkout success with `4242 4242 4242 4242` → webhook updates Supabase & UI.
     2. Mislabelled batch submit → QA Gate blocks → 0 meter events in Stripe.
     3. Accurate batch submit → QA Gate passes → Meter summary & Upcoming invoice update in Stripe Dashboard.
     4. Finalize invoice & Reject batch → Credit Note appears in app UI + Supabase + Stripe Dashboard.

---

## 6. 3-Minute Live Hackathon Demo Script

1. **0:00 – 0:30 (Problem + Customer):** Open `/` → *"US AI lab NovaVoice AI pays Indian team VeriLabel $0.50 per verified label—never for bad data."*
2. **0:30 – 1:00 (Subscribe + Webhook):** On `/client`, click **Subscribe**, pay via Stripe Hosted Checkout (`4242...`). Show FastAPI webhook `checkout.session.completed` updating Supabase & UI to **Active**.
3. **1:00 – 1:45 (Hard Trust Mechanism — Fail Case):** Switch to `/workbench`. Intentionally mislabel items in Batch #1 and submit. Show **QA Gate Failed → 0 Meter Events sent → $0.00 billed**.
4. **1:45 – 2:30 (Pass Case + Meter Sync):** Label Batch #2 accurately and submit. Show **QA Gate Passed → Stripe Meter Event fired** + switch to Stripe Dashboard showing updated **Meter Usage** and **Upcoming Invoice**.
5. **2:30 – 3:00 (Post-Delivery Reject → Auto Credit Note):** Finalize invoice, then on `/client` click **Reject Batch** in QA Audit. Show **Stripe Credit Note** created automatically in the app ledger, Supabase `credit_notes` table, and Stripe Dashboard!
