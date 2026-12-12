# VeriLabel — Quality-Gated AI Data Labelling & Automated Stripe Billing

Built for the **Make It Count Hackathon** (Track 1: Usage-Based — *Data labelling paid for on quality*).

Foreign AI labs (US/EU) pay Indian data labelling teams **only for labels that pass automated quality checks**. Failed batches trigger **$0.00** in Stripe usage charges, and post-delivery rejected batches automatically issue a **Stripe Credit Note** applied toward the customer's next invoice.

## Architecture

- **Frontend:** Next.js (App Router, TypeScript, Tailwind CSS) + `benjitaylor/skills` (`stageshow`) UI showcase kit (`frontend/`)
- **Backend:** FastAPI (Python) + Official Stripe Python SDK (`backend/`)
- **Database:** Supabase PostgreSQL (`supabase_schema.sql`)

## Key Stripe Capabilities Used

- **Hosted Checkout (`mode=subscription`):** Onboards global AI lab workspaces on a metered USD subscription.
- **Billing Meters (`verified_labels_submitted`):** Fires usage events with idempotent identifiers only when hidden Gold-Set QA thresholds pass.
- **Invoicing & Credit Notes:** Rejected post-delivery batches issue Stripe Credit Notes (`credit_amount`) toward future invoices.
- **Webhooks:** Signature-verified & idempotent event handling (`checkout.session.completed`, `invoice.finalized`, `invoice.paid`, `credit_note.created`).

## Documentation

See [DATA_LABELLING_STRIPE_PLAN.md](./DATA_LABELLING_STRIPE_PLAN.md) for the complete architecture, Stripe setup guide, and phase-wise build plan.
