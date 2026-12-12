-- VeriLabel Supabase PostgreSQL Schema
-- Run in Supabase Dashboard -> SQL Editor

-- 1. Client Organizations (Foreign AI Labs)
CREATE TABLE IF NOT EXISTS organizations (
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
CREATE TABLE IF NOT EXISTS batches (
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
CREATE TABLE IF NOT EXISTS task_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL,
  media_url TEXT,
  options JSONB NOT NULL,              -- e.g. ["Positive", "Negative", "Neutral"]
  is_gold BOOLEAN NOT NULL DEFAULT false, -- Hidden from Annotator UI
  expected_label TEXT,                 -- Set when is_gold = true
  submitted_label TEXT
);

-- 4. Credit Notes Issued for Rejected Batches
CREATE TABLE IF NOT EXISTS credit_notes (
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

-- 5. Stripe Webhook Idempotency Table
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,                 -- Stripe event.id (e.g. evt_...)
  event_type TEXT NOT NULL,
  summary TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful indexes for dashboard queries
CREATE INDEX IF NOT EXISTS idx_batches_org_id ON batches(organization_id);
CREATE INDEX IF NOT EXISTS idx_task_items_batch_id ON task_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_credit_notes_org_id ON credit_notes(organization_id);
