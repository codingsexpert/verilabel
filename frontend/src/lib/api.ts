import { getSupabaseClient } from "@/lib/supabase";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "";

export interface HealthStatus {
  status: string;
  service: string;
  stripe_configured: boolean;
  database_configured: boolean;
  database_mode?: string;
  meter_event_name: string;
}

export interface Organization {
  id: string;
  name: string;
  email: string;
  country: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  subscription_status: string;
  created_at: string;
}

export interface BatchSummary {
  id: string;
  organization_id: string;
  title: string;
  data_type: string;
  guidelines?: string | null;
  status: string;
  total_items: number;
  gold_items_count: number;
  gold_passed_count: number;
  billable_count: number;
  stripe_meter_event_id: string | null;
  stripe_invoice_id: string | null;
  created_at: string;
  submitted_at: string | null;
  audited_at: string | null;
}

export interface TaskItemClient {
  id: string;
  batch_id: string;
  prompt_text: string;
  media_url?: string | null;
  options: string[];
  is_gold: boolean;
  expected_label: string | null;
  submitted_label: string | null;
}

export interface BatchClientDetail extends BatchSummary {
  task_items: TaskItemClient[];
}

export interface TaskItemAnnotator {
  id: string;
  batch_id: string;
  prompt_text: string;
  media_url?: string | null;
  options: string[];
  submitted_label: string | null;
}

export interface BatchAnnotatorDetail {
  id: string;
  organization_id: string;
  title: string;
  data_type: string;
  guidelines?: string | null;
  status: string;
  total_items: number;
  billable_count: number;
  created_at: string;
  submitted_at: string | null;
  task_items: TaskItemAnnotator[];
}

export interface BatchSubmitResult {
  batch_id: string;
  status: string;
  qa_passed: boolean;
  gold_items_count: number;
  gold_passed_count: number;
  gold_accuracy: number;
  billable_count: number;
  estimated_charge_cents: number;
  billing_blocked: boolean;
  speed_trap_flagged?: boolean;
  meter_event_identifier: string | null;
  message: string;
}

export interface CreditNote {
  id: string;
  organization_id: string;
  batch_id: string;
  stripe_credit_note_id: string;
  stripe_invoice_id: string | null;
  amount_cents: number;
  reason: string;
  status: string;
  created_at: string;
}

export interface BillingSummary {
  organization: {
    id: string;
    name: string;
    email: string;
    country: string;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    subscription_status: string;
  };
  local_metrics: {
    verified_billable_labels: number;
    estimated_verified_cents: number;
    blocked_batches_count: number;
    blocked_savings_cents?: number;
    issued_credits_cents: number;
    total_saved_cents?: number;
    label_price_cents: number;
  };
  stripe: {
    connected: boolean;
    meter_reported_units: number | null;
    customer_balance_cents: number;
    upcoming_invoice: {
      amount_due: number | null;
      subtotal: number | null;
      total: number | null;
      currency: string | null;
    } | null;
    invoices: Array<{
      id: string;
      number: string | null;
      status: string | null;
      amount_due: number;
      amount_paid: number;
      currency: string;
      hosted_invoice_url: string | null;
      created: number;
    }>;
    credit_notes: Array<{
      id: string;
      invoice: string;
      amount: number;
      credit_amount: number;
      reason: string | null;
      status: string;
      memo: string | null;
      created: number;
    }>;
    stripe_error: string | null;
  };
  credit_notes_ledger: Array<{
    id: string;
    batch_id: string;
    stripe_credit_note_id: string;
    stripe_invoice_id: string | null;
    amount_cents: number;
    reason: string;
    status: string;
    created_at: string;
  }>;
  recent_webhooks: Array<{
    id: string;
    event_type: string;
    summary: string | null;
    processed_at: string;
  }>;
}

const TOKEN_STORAGE_KEY = "verilabel_access_token";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function resolveFreshToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data } = await sb.auth.getSession();
      if (data.session?.access_token) {
        setAuthToken(data.session.access_token);
        return data.session.access_token;
      }
    } catch {
      // Fall back to stored token if Supabase getSession fails
    }
  }
  return getAuthToken();
}

async function forceRefreshToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data } = await sb.auth.refreshSession();
      if (data.session?.access_token) {
        setAuthToken(data.session.access_token);
        return data.session.access_token;
      }
    } catch {
      // Ignore refresh failure
    }
  }
  setAuthToken(null);
  return null;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let token = await resolveFreshToken();
  let res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401 && token) {
    token = await forceRefreshToken();
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers || {}),
      },
    });
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as {
        detail?: string | Array<{ msg?: string }>;
      };
      if (typeof errBody.detail === "string") {
        detail = errBody.detail;
      } else if (Array.isArray(errBody.detail) && errBody.detail.length > 0) {
        detail = errBody.detail
          .map((item) =>
            (item.msg || "Validation error").replace(/^Value error,\s*/i, "")
          )
          .join(" · ");
      }
    } catch {
      // Ignore JSON parse error on non-JSON error responses
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

export async function fetchHealthStatus(): Promise<HealthStatus | null> {
  try {
    return await apiRequest<HealthStatus>("/api/health");
  } catch {
    return null;
  }
}

export function seedDemo(reset = false): Promise<{
  organization_id: string;
  organization_name: string;
  created_batches: number;
  reset: boolean;
}> {
  return apiRequest(`/api/demo/seed?reset=${reset ? "true" : "false"}`, {
    method: "POST",
  });
}

export function fetchOrgs(): Promise<Organization[]> {
  return apiRequest("/api/orgs");
}

export function fetchBatches(organizationId?: string): Promise<BatchSummary[]> {
  const q = organizationId ? `?organization_id=${organizationId}` : "";
  return apiRequest(`/api/batches${q}`);
}

export function fetchBatchClient(batchId: string): Promise<BatchClientDetail> {
  return apiRequest(`/api/batches/${batchId}?view=client`);
}

export function fetchBatchAnnotator(
  batchId: string
): Promise<BatchAnnotatorDetail> {
  return apiRequest(`/api/batches/${batchId}?view=annotator`);
}

export function submitBatchLabels(
  batchId: string,
  labels: Array<{ task_item_id: string; submitted_label: string }>,
  options?: { elapsed_seconds?: number; ai_assisted?: boolean }
): Promise<BatchSubmitResult> {
  return apiRequest(`/api/batches/${batchId}/submit`, {
    method: "POST",
    body: JSON.stringify({
      labels,
      elapsed_seconds: options?.elapsed_seconds,
      ai_assisted: options?.ai_assisted ?? false,
    }),
  });
}

export function suggestBatchLabels(
  batchId: string,
  offset = 0,
  limit = 60
): Promise<{
  batch_id: string;
  source: string;
  model: string | null;
  few_shot_used?: number;
  total_items?: number;
  offset?: number;
  has_more?: boolean;
  suggestions: Array<{
    task_item_id: string;
    suggested_label: string;
    confidence?: number;
    routing_tier?: "fast_track" | "human_review";
    uncertainty_score?: number;
  }>;
}> {
  return apiRequest(
    `/api/batches/${batchId}/ai-suggest?offset=${offset}&limit=${limit}`,
    {
      method: "POST",
    }
  );
}

export function createBatch(payload: {
  organization_id: string;
  title: string;
  data_type: "text_classification" | "rlhf_ranking" | "image_classification";
  guidelines?: string | null;
  items: Array<{
    prompt_text: string;
    media_url?: string | null;
    options: string[];
    is_gold: boolean;
    expected_label: string | null;
  }>;
}): Promise<BatchClientDetail> {
  return apiRequest("/api/batches", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function rejectBatch(
  batchId: string,
  reason: string
): Promise<{
  batch_id: string;
  status: string;
  credit_note: CreditNote;
  message: string;
}> {
  return apiRequest(`/api/batches/${batchId}/reject`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function startStripeCheckout(
  organizationId: string
): Promise<{ session_id: string; checkout_url: string }> {
  return apiRequest("/api/stripe/checkout", {
    method: "POST",
    body: JSON.stringify({ organization_id: organizationId }),
  });
}

export function syncStripeSession(sessionId: string): Promise<{
  organization_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  subscription_status: string;
}> {
  return apiRequest("/api/stripe/sync-session", {
    method: "POST",
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export function finalizeDemoInvoice(organizationId: string): Promise<{
  invoice_id: string;
  status: string;
  amount_due: number;
  amount_paid: number;
  hosted_invoice_url: string | null;
  batches_linked: number;
}> {
  return apiRequest("/api/stripe/finalize-demo-invoice", {
    method: "POST",
    body: JSON.stringify({ organization_id: organizationId }),
  });
}

export function fetchBillingSummary(
  organizationId: string
): Promise<BillingSummary> {
  return apiRequest(
    `/api/stripe/billing-summary?organization_id=${organizationId}`
  );
}

export function exportBatchUrl(
  batchId: string,
  format: "json" | "csv" | "jsonl"
): string {
  return `${API_BASE_URL}/api/batches/${batchId}/export?format=${format}`;
}

export interface BatchCertificate {
  batch_id: string;
  title: string;
  organization_name: string;
  data_type: string;
  status: string;
  verified: boolean;
  total_items: number;
  billable_count: number;
  gold_items_count: number;
  gold_passed_count: number;
  gold_accuracy_pct: number;
  dataset_sha256: string;
  stripe_meter_event_id: string | null;
  created_at: string;
  submitted_at: string | null;
}

export function fetchBatchCertificate(
  batchId: string
): Promise<BatchCertificate> {
  return apiRequest(`/api/batches/${batchId}/certificate`);
}

export interface BatchConsensusResult {
  batch_id: string;
  total_checked: number;
  agreement_count: number;
  consensus_pct: number;
  human_gemini_agreement_pct?: number;
  human_groq_agreement_pct?: number;
  inter_model_agreement_pct?: number;
  human_vs_jury_kappa?: number;
  gemini_vs_groq_kappa?: number;
  models_used?: Record<string, string>;
  disputed_items: Array<{
    task_item_id: string;
    prompt_text: string;
    annotator_label: string;
    second_opinion_label: string;
    gemini_label?: string;
    groq_label?: string;
    confidence: number;
    consensus_status?: string;
  }>;
}

export function runBatchConsensus(
  batchId: string
): Promise<BatchConsensusResult> {
  return apiRequest(`/api/batches/${batchId}/consensus`, {
    method: "POST",
  });
}

export interface ModelBenchmarkMetrics {
  model: string;
  source: string;
  gold_accuracy_pct: number;
  macro_f1: number;
  latency_ms: number;
}

export interface BatchAiEvalResult {
  batch_id: string;
  gold_items_count: number;
  winner: "gemini" | "groq" | "tie";
  models: {
    gemini?: ModelBenchmarkMetrics;
    groq?: ModelBenchmarkMetrics;
  };
  breakdown: Array<{
    task_item_id: string;
    prompt_text: string;
    expected_label: string;
    gemini_label: string;
    groq_label: string;
  }>;
}

export function runBatchAiEval(batchId: string): Promise<BatchAiEvalResult> {
  return apiRequest(`/api/batches/${batchId}/ai-eval`, {
    method: "POST",
  });
}

export interface BatchSemanticAuditResult {
  batch_id: string;
  total_non_gold: number;
  unique_clusters_count: number;
  redundant_items_count: number;
  dedup_savings_pct: number;
  duplicate_clusters_count: number;
  duplicate_pairs: Array<{
    item_a_id: string;
    item_b_id: string;
    prompt_a: string;
    prompt_b: string;
    similarity: number;
  }>;
  gold_leakage_count: number;
  gold_leakage: Array<{
    task_item_id: string;
    gold_item_id: string;
    task_prompt: string;
    gold_prompt: string;
    similarity: number;
  }>;
  similarity_threshold: number;
}

export function fetchBatchSemanticAudit(
  batchId: string
): Promise<BatchSemanticAuditResult> {
  return apiRequest(`/api/batches/${batchId}/semantic-audit`);
}

export interface BatchAnalyticsResult {
  batch_id: string;
  total_labelled: number;
  distribution: Array<{
    label: string;
    count: number;
    pct: number;
  }>;
  gold_evaluated_count: number;
  gold_accuracy_pct: number | null;
  labels: string[];
  confusion_matrix: Record<string, Record<string, number>>;
}

export function fetchBatchAnalytics(
  batchId: string
): Promise<BatchAnalyticsResult> {
  return apiRequest(`/api/batches/${batchId}/analytics`);
}

export interface LeaderboardEntry {
  display_name: string;
  verified_labels_count: number;
  avg_gold_accuracy_pct: number;
  total_earned_cents: number;
  batches_completed: number;
  tier: "Principal QA" | "Senior Reviewer" | "Verified";
}

export function fetchAnnotatorLeaderboard(): Promise<{
  leaders: LeaderboardEntry[];
}> {
  return apiRequest("/api/payouts/leaderboard");
}

export function testOrgWebhook(orgId: string): Promise<{
  organization_id: string;
  webhook_url: string;
  event_type: string;
  delivered: boolean;
  message: string;
}> {
  return apiRequest(`/api/orgs/${orgId}/webhook/test`, {
    method: "POST",
  });
}

export interface AuthSessionInfo {
  authenticated: boolean;
  auth_enforced: boolean;
  email?: string | null;
  phone?: string | null;
  role: string;
  organization_id?: string | null;
}

export async function fetchAuthMe(): Promise<AuthSessionInfo> {
  try {
    return await apiRequest<AuthSessionInfo>("/api/auth/me");
  } catch {
    return {
      authenticated: false,
      auth_enforced: true,
      role: "anonymous",
    };
  }
}

export async function devLogin(
  email: string,
  role: "client" | "annotator"
): Promise<{
  access_token: string;
  role: string;
  email: string;
  organization_id: string | null;
}> {
  const res = await apiRequest<{
    access_token: string;
    role: string;
    email: string;
    organization_id: string | null;
  }>("/api/auth/dev-login", {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });
  setAuthToken(res.access_token);
  return res;
}

export async function sendEmailOtp(
  email: string,
  role: "client" | "annotator"
): Promise<{
  sent: boolean;
  email: string;
  delivery: "email";
  expires_in_seconds: number;
  challenge_token: string;
}> {
  return apiRequest("/api/auth/email-otp/send", {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });
}

export async function verifyEmailOtp(
  email: string,
  otp: string,
  challengeToken: string,
  role: "client" | "annotator"
): Promise<{
  access_token: string;
  role: string;
  email: string;
  organization_id: string | null;
}> {
  const res = await apiRequest<{
    access_token: string;
    role: string;
    email: string;
    organization_id: string | null;
  }>("/api/auth/email-otp/verify", {
    method: "POST",
    body: JSON.stringify({
      email,
      otp,
      challenge_token: challengeToken,
      role,
    }),
  });
  setAuthToken(res.access_token);
  return res;
}

export async function sendPhoneOtp(
  phone: string,
  role: "client" | "annotator"
): Promise<{
  sent: boolean;
  phone: string;
  delivery: "sms";
  expires_in_seconds: number;
  challenge_token: string;
}> {
  return apiRequest("/api/auth/phone-otp/send", {
    method: "POST",
    body: JSON.stringify({ phone, role }),
  });
}

export async function verifyPhoneOtp(
  phone: string,
  otp: string,
  challengeToken: string,
  role: "client" | "annotator"
): Promise<{
  access_token: string;
  role: string;
  phone: string;
  organization_id: string | null;
}> {
  const res = await apiRequest<{
    access_token: string;
    role: string;
    phone: string;
    organization_id: string | null;
  }>("/api/auth/phone-otp/verify", {
    method: "POST",
    body: JSON.stringify({
      phone,
      otp,
      challenge_token: challengeToken,
      role,
    }),
  });
  setAuthToken(res.access_token);
  return res;
}

export interface ApiKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  is_active: boolean;
  created_at: string;
  last_used_at: string | null;
}

export function fetchApiKeys(organizationId: string): Promise<ApiKeySummary[]> {
  return apiRequest(`/api/keys?organization_id=${organizationId}`);
}

export function createApiKey(
  organizationId: string,
  name: string
): Promise<{
  id: string;
  name: string;
  key_prefix: string;
  api_key: string;
  created_at: string;
}> {
  return apiRequest("/api/keys", {
    method: "POST",
    body: JSON.stringify({ organization_id: organizationId, name }),
  });
}

export function revokeApiKey(keyId: string): Promise<{ id: string; is_active: boolean }> {
  return apiRequest(`/api/keys/${keyId}`, { method: "DELETE" });
}

export function updateOrgWebhook(
  orgId: string,
  webhookUrl: string | null
): Promise<{ organization_id: string; webhook_url: string | null }> {
  return apiRequest(`/api/orgs/${orgId}/webhook`, {
    method: "PATCH",
    body: JSON.stringify({ webhook_url: webhookUrl }),
  });
}

export function createOrganization(payload: {
  name: string;
  email: string;
  country?: string;
}): Promise<Organization> {
  return apiRequest("/api/orgs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function uploadTaskImage(
  file: File
): Promise<{ media_url: string; bucket: string; path: string }> {
  const formData = new FormData();
  formData.append("file", file);
  let token = await resolveFreshToken();
  let res = await fetch(`${API_BASE_URL}/api/storage/upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
  });
  if (res.status === 401 && token) {
    token = await forceRefreshToken();
    res = await fetch(`${API_BASE_URL}/api/storage/upload`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
  }
  if (!res.ok) {
    let detail = `Upload failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return (await res.json()) as { media_url: string; bucket: string; path: string };
}

export interface PayoutSummary {
  total_earned_cents: number;
  pending_payout_cents: number;
  paid_cents: number;
  verified_labels_count: number;
  avg_gold_accuracy_pct: number;
  platform_margin_cents: number;
  payouts: Array<{
    id: string;
    batch_id: string;
    batch_title: string;
    verified_labels_count: number;
    annotator_cents: number;
    gold_accuracy_pct: number;
    status: string;
    stripe_transfer_id: string | null;
    created_at: string;
  }>;
}

export function fetchPayoutsSummary(): Promise<PayoutSummary> {
  return apiRequest("/api/payouts/summary");
}

export function settlePayout(payoutId: string): Promise<{
  id: string;
  status: string;
  annotator_cents: number;
  stripe_transfer_id: string | null;
}> {
  return apiRequest(`/api/payouts/${payoutId}/settle`, { method: "POST" });
}

export function formatUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export interface BatchDriftResult {
  batch_id: string;
  baseline_batches_count: number;
  baseline_count: number;
  current_count: number;
  js_divergence: number;
  psi: number;
  drift_status: "stable" | "moderate_drift" | "significant_drift" | "insufficient_data";
  per_label: Array<{
    label: string;
    baseline_pct: number;
    current_pct: number;
    delta_pct: number;
  }>;
}

export interface BatchCalibrationResult {
  batch_id: string;
  source?: string;
  model: string | null;
  calibration: {
    sample_count: number;
    ece: number;
    brier_score: number;
    mean_confidence: number;
    accuracy: number;
    calibration_status: string;
    bins: Array<{
      range: string;
      count: number;
      avg_confidence: number | null;
      avg_accuracy: number | null;
      gap: number | null;
    }>;
  };
  selective_classification: {
    sample_count: number;
    target_max_error_rate: number;
    recommended_threshold: number | null;
    recommended_coverage: number;
    recommended_error_rate: number;
    curve: Array<{
      threshold: number;
      coverage: number;
      error_rate: number;
      accepted_count: number;
    }>;
  };
}

export interface BatchDawidSkeneResult {
  batch_id: string;
  ai_source?: string;
  item_count: number;
  raters: string[];
  labels: string[];
  iterations: number;
  class_priors: Record<string, number>;
  rater_reliability: Record<string, number>;
  inferred_items: Array<{
    index: number;
    consensus_label: string;
    posterior_confidence: number;
    entropy: number;
    posteriors: Record<string, number>;
  }>;
}

export function fetchBatchDrift(batchId: string): Promise<BatchDriftResult> {
  return apiRequest(`/api/batches/${batchId}/drift`);
}

export function runBatchCalibration(
  batchId: string,
  maxErrorRate = 0.05
): Promise<BatchCalibrationResult> {
  return apiRequest(
    `/api/batches/${batchId}/calibration?max_error_rate=${encodeURIComponent(
      String(maxErrorRate)
    )}`,
    { method: "POST" }
  );
}

export function runBatchDawidSkene(
  batchId: string
): Promise<BatchDawidSkeneResult> {
  return apiRequest(`/api/batches/${batchId}/dawid-skene`, { method: "POST" });
}
