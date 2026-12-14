"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  Gauge,
  Plus,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import {
  createOrganization,
  exportBatchUrl,
  fetchAuthMe,
  fetchBatchClient,
  fetchBatches,
  fetchBillingSummary,
  fetchOrgs,
  finalizeDemoInvoice,
  formatUsd,
  rejectBatch,
  runBatchConsensus,
  seedDemo,
  startStripeCheckout,
  syncStripeSession,
  type BatchClientDetail,
  type BatchConsensusResult,
  type BatchSummary,
  type BillingSummary,
  type Organization,
} from "@/lib/api";
import { BillingLedgerPanel } from "@/components/client/BillingLedgerPanel";
import { CreateBatchModal } from "@/components/client/CreateBatchModal";
import { DeveloperApiPanel } from "@/components/client/DeveloperApiPanel";
import { StatusBadge } from "@/components/client/StatusBadge";

const TASK_TYPE_LABELS: Record<string, string> = {
  text_classification: "Text Tagging",
  rlhf_ranking: "Safety Review",
  image_classification: "Image Vision",
};

function ClientPortalInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const checkoutParam = searchParams.get("checkout");
  const sessionIdParam = searchParams.get("session_id");

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [org, setOrg] = useState<Organization | null>(null);
  const [showNewOrg, setShowNewOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgEmail, setNewOrgEmail] = useState("");
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    tone: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [batchDetails, setBatchDetails] = useState<
    Record<string, BatchClientDetail>
  >({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState(
    "Labels failed internal accuracy review"
  );
  const [rejectBusy, setRejectBusy] = useState(false);
  const [consensusByBatch, setConsensusByBatch] = useState<
    Record<string, BatchConsensusResult>
  >({});
  const [consensusBusyId, setConsensusBusyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"batches" | "billing" | "api">("batches");

  const loadWorkspace = useCallback(async (preferOrgId?: string) => {
    const hasCached =
      typeof window !== "undefined" &&
      Boolean(window.sessionStorage.getItem("verilabel_cached_client"));
    if (!hasCached) setLoading(true);
    try {
      let orgList = await fetchOrgs();
      if (orgList.length === 0) {
        await seedDemo(false);
        orgList = await fetchOrgs();
      }
      setOrgs(orgList);
      const savedId =
        preferOrgId ||
        (typeof window !== "undefined"
          ? window.localStorage.getItem("verilabel_org_id")
          : null);
      const primaryOrg =
        (savedId && orgList.find((o) => o.id === savedId)) ||
        orgList[0] ||
        null;
      setOrg(primaryOrg);
      if (primaryOrg) {
        if (typeof window !== "undefined") {
          window.localStorage.setItem("verilabel_org_id", primaryOrg.id);
        }
        // Load batches immediately without waiting on 5 Stripe API calls
        const batchesPromise = fetchBatches(primaryOrg.id).then((batchList) => {
          setBatches(batchList);
          setLoading(false);
          if (typeof window !== "undefined") {
            try {
              window.sessionStorage.setItem(
                "verilabel_cached_client",
                JSON.stringify({ org: primaryOrg, batches: batchList })
              );
            } catch {
              // ignore quota errors
            }
          }
          return batchList;
        });
        const billingPromise = fetchBillingSummary(primaryOrg.id)
          .then((billing) => {
            setSummary(billing);
            return billing;
          })
          .catch(() => null);
        await Promise.all([batchesPromise, billingPromise]);
      } else {
        setLoading(false);
      }
    } catch (err) {
      setBanner({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not connect to backend server.",
      });
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const me = await fetchAuthMe();
      if (!active) return;
      if (!me.authenticated && me.auth_enforced) {
        router.replace("/login");
        return;
      }
      if (typeof window !== "undefined") {
        try {
          const raw = window.sessionStorage.getItem("verilabel_cached_client");
          if (raw) {
            const parsed = JSON.parse(raw) as {
              org?: Organization;
              batches?: BatchSummary[];
            };
            if (parsed.org && Array.isArray(parsed.batches)) {
              setOrg(parsed.org);
              setBatches(parsed.batches);
              setLoading(false);
            }
          }
        } catch {
          // ignore cache parse errors
        }
      }
      if (checkoutParam === "success" && sessionIdParam) {
        try {
          await syncStripeSession(sessionIdParam);
          if (active) {
            setBanner({
              tone: "success",
              text: "Subscription is now active. You will only be billed for labels that pass quality checks.",
            });
          }
        } catch (err) {
          if (active) {
            setBanner({
              tone: "warning",
              text:
                err instanceof Error
                  ? `Checkout finished — syncing status: ${err.message}`
                  : "Checkout finished; syncing subscription status.",
            });
          }
        }
      } else if (checkoutParam === "canceled") {
        setBanner({
          tone: "warning",
          text: "Checkout canceled — no card was charged.",
        });
      }
      await loadWorkspace();
    }
    init();
    return () => {
      active = false;
    };
  }, [checkoutParam, sessionIdParam, loadWorkspace, router]);

  async function handleCheckout() {
    if (!org) return;
    setCheckoutBusy(true);
    setBanner(null);
    try {
      const { checkout_url } = await startStripeCheckout(org.id);
      window.location.href = checkout_url;
    } catch (err) {
      setBanner({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not start Stripe Checkout.",
      });
      setCheckoutBusy(false);
    }
  }

  async function handleResetDemo() {
    setBanner(null);
    try {
      await seedDemo(true);
      setBatchDetails({});
      setExpandedBatchId(null);
      await loadWorkspace();
      setBanner({
        tone: "success",
        text: "Demo data reset to fresh batches.",
      });
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Reset failed.",
      });
    }
  }

  async function handleToggleInspect(batchId: string) {
    if (expandedBatchId === batchId) {
      setExpandedBatchId(null);
      return;
    }
    setExpandedBatchId(batchId);
    if (!batchDetails[batchId]) {
      try {
        const detail = await fetchBatchClient(batchId);
        setBatchDetails((prev) => ({ ...prev, [batchId]: detail }));
      } catch (err) {
        setBanner({
          tone: "error",
          text: err instanceof Error ? err.message : "Could not load items.",
        });
      }
    }
  }

  async function handleRejectSubmit(batchId: string) {
    setRejectBusy(true);
    setBanner(null);
    try {
      const res = await rejectBatch(batchId, rejectReason);
      setRejectingId(null);
      setBanner({ tone: "success", text: res.message });
      await loadWorkspace();
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not issue credit.",
      });
    } finally {
      setRejectBusy(false);
    }
  }

  async function handleFinalizeInvoice() {
    if (!org) return;
    setFinalizing(true);
    setBanner(null);
    try {
      const res = await finalizeDemoInvoice(org.id);
      setBanner({
        tone: "success",
        text: `Stripe invoice ${res.invoice_id} created (${res.status}) for ${res.batches_linked} batch(es).`,
      });
      await loadWorkspace();
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to create invoice.",
      });
    } finally {
      setFinalizing(false);
    }
  }

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!newOrgName.trim() || !newOrgEmail.trim()) return;
    setCreatingOrg(true);
    setBanner(null);
    try {
      const created = await createOrganization({
        name: newOrgName.trim(),
        email: newOrgEmail.trim(),
        country: "US",
      });
      setNewOrgName("");
      setNewOrgEmail("");
      setShowNewOrg(false);
      await loadWorkspace(created.id);
      setBanner({
        tone: "success",
        text: `Workspace "${created.name}" created and selected.`,
      });
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not create workspace.",
      });
    } finally {
      setCreatingOrg(false);
    }
  }

  const hasUninvoicedVerified = batches.some(
    (b) => b.status === "verified_billed" && !b.stripe_invoice_id
  );
  const pendingCount = batches.filter((b) => b.status === "pending").length;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:gap-6 sm:px-8 sm:py-8">
      {banner && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] ${
            banner.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : banner.tone === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {banner.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : banner.tone === "warning" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Atlassian PageHeader */}
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-[#dfe1e6] pb-4">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#626f86]">
            VeriLabel / Client Portal
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            {orgs.length > 1 ? (
              <select
                aria-label="Select workspace"
                value={org?.id || ""}
                onChange={(e) => loadWorkspace(e.target.value)}
                className="ads-btn-subtle max-w-full rounded-md px-2.5 py-1 text-xl font-semibold tracking-tight text-[#172b4d] focus:border-[#0c66e4] focus:outline-none"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            ) : (
              <h1 className="text-2xl font-semibold tracking-tight text-[#172b4d]">
                {org ? org.name : "Client Portal"}
              </h1>
            )}
            {org && <StatusBadge status={org.subscription_status} />}
            <button
              type="button"
              onClick={() => setShowNewOrg((prev) => !prev)}
              className="ads-btn-subtle rounded-md px-2.5 py-1 text-[11px] font-medium text-[#44546f]"
            >
              {showNewOrg ? "Cancel" : "+ Workspace"}
            </button>
          </div>
          <p className="mt-1 text-[13px] text-[#44546f]">
            {org
              ? "$0.50 per verified label · Pay $0 if quality fails"
              : "Loading workspace..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDemo}
            title="Reset demo batches"
            className="ads-btn-subtle inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          <button
            type="button"
            onClick={handleCheckout}
            disabled={checkoutBusy || !org}
            className="ads-btn-subtle inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium disabled:opacity-50"
          >
            <CreditCard className="h-3.5 w-3.5 text-[#44546f]" />
            {checkoutBusy
              ? "Opening Stripe..."
              : org?.subscription_status === "active"
                ? "Update Card"
                : "Connect Card ($0.50/label)"}
          </button>

          {org && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="ads-btn-primary inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Batch
            </button>
          )}
        </div>
      </section>

      {/* Create New Workspace Inline Form */}
      {showNewOrg && (
        <form
          onSubmit={handleCreateOrg}
          className="liquid-glass flex flex-wrap items-end gap-3 rounded-2xl p-4"
        >
          <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs font-medium text-zinc-700">
            Workspace Name
            <input
              type="text"
              required
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="Acme Robotics AI"
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none"
            />
          </label>
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs font-medium text-zinc-700">
            Billing Email
            <input
              type="email"
              required
              value={newOrgEmail}
              onChange={(e) => setNewOrgEmail(e.target.value)}
              placeholder="billing@acmerobotics.ai"
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={creatingOrg}
            className="taste-btn rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {creatingOrg ? "Creating..." : "Create Workspace"}
          </button>
        </form>
      )}

      {/* Bento KPI Grid */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="taste-card liquid-glass rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-zinc-600">Verified Labels</p>
            <CheckCircle2 className="h-4 w-4 text-zinc-500" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
            {summary?.local_metrics.verified_billable_labels ?? 0}
          </p>
          <p className="mt-1 text-xs text-zinc-600 tabular-nums">
            {formatUsd(summary?.local_metrics.estimated_verified_cents ?? 0)} billed
          </p>
        </div>

        <div className="taste-card liquid-glass rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-zinc-600">Blocked Batches</p>
            <ShieldAlert className="h-4 w-4 text-zinc-500" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
            {summary?.local_metrics.blocked_batches_count ?? 0}
          </p>
          <p className="mt-1 text-xs font-medium text-emerald-700 tabular-nums">
            $0.00 charged · {formatUsd(summary?.local_metrics.total_saved_cents ?? 0)} saved
          </p>
        </div>

        <div className="taste-card liquid-glass rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-zinc-600">Credits Issued</p>
            <RotateCcw className="h-4 w-4 text-zinc-500" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
            {formatUsd(summary?.local_metrics.issued_credits_cents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-zinc-600">From rejected batches</p>
        </div>

        <div className="taste-card liquid-glass rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-zinc-600">Stripe Meter Units</p>
            <Gauge className="h-4 w-4 text-zinc-500" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
            {summary?.stripe.meter_reported_units != null
              ? summary.stripe.meter_reported_units
              : 0}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            {summary?.stripe.connected ? "Synced with Stripe" : "Awaiting card"}
          </p>
        </div>
      </section>

      {/* Helpful Next-Step Hint */}
      {org && (org.subscription_status !== "active" || pendingCount > 0) && (
        <div className="liquid-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[13px] text-zinc-800">
          {org.subscription_status !== "active" ? (
            <>
              <span>
                <strong>Step 1:</strong> Connect your billing card to activate
                live metering, or jump straight to labelling.
              </span>
              <Link
                href="/workbench"
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-950 hover:underline"
              >
                Open Team Workbench
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          ) : (
            <>
              <span>
                <strong>{pendingCount}</strong> batch(es) ready for your
                labelling team.
              </span>
              <Link
                href="/workbench"
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-950 hover:underline"
              >
                Label in Workbench
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}
        </div>
      )}

      {/* Atlassian Section Tabs */}
      <nav
        aria-label="Client portal sections"
        className="flex items-center gap-1 border-b border-[#dfe1e6]"
      >
        {(
          [
            { id: "batches", label: "Batches & QA", count: batches.length },
            {
              id: "billing",
              label: "Billing & Ledger",
              count: summary?.stripe.invoices.length ?? 0,
            },
            { id: "api", label: "API & Webhooks" },
          ] as const
        ).map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium transition-colors ${
                active
                  ? "text-[#0c66e4]"
                  : "text-[#44546f] hover:text-[#172b4d]"
              }`}
            >
              <span>{t.label}</span>
              {"count" in t && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                    active
                      ? "bg-[#e9f2ff] text-[#0c66e4]"
                      : "bg-[#f1f2f4] text-[#44546f]"
                  }`}
                >
                  {t.count}
                </span>
              )}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0c66e4]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Tab Content */}
      {activeTab === "batches" && (
      <section className="ads-card min-w-0 rounded-xl">
        <div className="flex items-center justify-between border-b border-[#dfe1e6] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-zinc-950">
              Your Labelling Batches
            </h2>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-600 tabular-nums">
              {batches.length}
            </span>
          </div>
          <Link
            href="/workbench"
            className="text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950"
          >
            Go to Workbench →
          </Link>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3 p-5">
            <div className="h-14 rounded-xl border border-white/50 bg-[#e8dcc0]/35" />
            <div className="h-14 rounded-xl border border-white/50 bg-[#e8dcc0]/35" />
            <div className="h-14 rounded-xl border border-white/50 bg-[#e8dcc0]/35" />
          </div>
        ) : (
          <div className="max-h-[640px] divide-y divide-zinc-100 overflow-y-auto overscroll-contain">
            {batches.map((batch) => {
              const isExpanded = expandedBatchId === batch.id;
              const detail = batchDetails[batch.id];
              const isRejecting = rejectingId === batch.id;
              const typeLabel =
                TASK_TYPE_LABELS[batch.data_type] || batch.data_type;

              return (
                <div
                  key={batch.id}
                  className="px-5 py-4 transition-colors hover:bg-zinc-50/60"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-[14px] font-medium text-zinc-950">
                          {batch.title}
                        </h3>
                        <StatusBadge status={batch.status} />
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500">
                        <span>{typeLabel}</span>
                        <span className="text-zinc-300">•</span>
                        <span className="tabular-nums">
                          {batch.total_items} items
                        </span>
                        <span className="text-zinc-300">•</span>
                        <span className="tabular-nums">
                          {batch.submitted_at
                            ? `Gold QA ${batch.gold_passed_count}/${batch.gold_items_count}`
                            : `${batch.gold_items_count} hidden Gold checks`}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-mono text-sm font-semibold text-zinc-950 tabular-nums">
                        {batch.status === "qa_failed_blocked"
                          ? "$0.00"
                          : batch.status === "client_rejected_credited"
                            ? `-${formatUsd(batch.billable_count * 50)}`
                            : batch.status === "verified_billed"
                              ? formatUsd(batch.billable_count * 50)
                              : "—"}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleToggleInspect(batch.id)}
                        className={`taste-btn inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          isExpanded
                            ? "border-zinc-950 bg-zinc-950 text-white"
                            : "liquid-glass-pill text-zinc-800 hover:bg-white/80 hover:text-zinc-950"
                        }`}
                      >
                        {isExpanded ? "Close" : "Inspect"}
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3.5 overflow-hidden rounded-xl border border-white/70 bg-white/45 backdrop-blur-sm">
                      {batch.status === "verified_billed" && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/60 bg-white/35 px-4 py-2.5">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                            Batch Actions
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={exportBatchUrl(batch.id, "jsonl")}
                              download
                              className="taste-btn liquid-glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-white/80"
                            >
                              <Download className="h-3 w-3" />
                              HF JSONL
                            </a>
                            <a
                              href={exportBatchUrl(batch.id, "csv")}
                              download
                              className="taste-btn liquid-glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-white/80"
                            >
                              <Download className="h-3 w-3" />
                              Export CSV
                            </a>
                            <a
                              href={exportBatchUrl(batch.id, "json")}
                              download
                              className="taste-btn liquid-glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-white/80"
                            >
                              <Download className="h-3 w-3" />
                              Export JSON
                            </a>
                            <Link
                              href={`/verify/${batch.id}`}
                              className="taste-btn liquid-glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-white/80"
                            >
                              Certificate →
                            </Link>
                            <button
                              type="button"
                              disabled={consensusBusyId === batch.id}
                              onClick={async () => {
                                setConsensusBusyId(batch.id);
                                try {
                                  const res = await runBatchConsensus(batch.id);
                                  setConsensusByBatch((prev) => ({
                                    ...prev,
                                    [batch.id]: res,
                                  }));
                                } catch (err) {
                                  setBanner({
                                    tone: "error",
                                    text:
                                      err instanceof Error
                                        ? err.message
                                        : "Consensus audit failed.",
                                  });
                                } finally {
                                  setConsensusBusyId(null);
                                }
                              }}
                              className="taste-btn liquid-glass-pill rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-white/80 disabled:opacity-50"
                            >
                              {consensusBusyId === batch.id
                                ? "Auditing..."
                                : "Consensus Audit"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setRejectingId(isRejecting ? null : batch.id)
                              }
                              className="taste-btn liquid-glass-pill rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                            >
                              Reject & Issue Credit
                            </button>
                          </div>
                        </div>
                      )}

                      {consensusByBatch[batch.id] && (
                        <div className="border-b border-white/60 bg-white/35 px-4 py-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-zinc-900">
                              AI + Human Consensus:{" "}
                              <span
                                className={
                                  consensusByBatch[batch.id].consensus_pct >= 80
                                    ? "text-emerald-700"
                                    : "text-amber-700"
                                }
                              >
                                {consensusByBatch[batch.id].consensus_pct}%
                              </span>{" "}
                              ({consensusByBatch[batch.id].agreement_count}/
                              {consensusByBatch[batch.id].total_checked} agreed)
                            </span>
                            <span className="text-[11px] text-zinc-500">
                              {consensusByBatch[batch.id].disputed_items.length}{" "}
                              disputed item(s)
                            </span>
                          </div>
                          {consensusByBatch[batch.id].disputed_items.length >
                            0 && (
                            <div className="mt-2 space-y-1.5">
                              {consensusByBatch[batch.id].disputed_items.map(
                                (d) => (
                                  <div
                                    key={d.task_item_id}
                                    className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-950"
                                  >
                                    <span className="font-medium">
                                      Disputed:
                                    </span>{" "}
                                    &ldquo;{d.prompt_text.slice(0, 75)}&rdquo; ·
                                    Human:{" "}
                                    <span className="font-semibold">
                                      {d.annotator_label}
                                    </span>{" "}
                                    vs Second Opinion:{" "}
                                    <span className="font-semibold">
                                      {d.second_opinion_label}
                                    </span>{" "}
                                    ({d.confidence}%)
                                  </div>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {isRejecting && (
                        <div className="flex flex-wrap items-center gap-2.5 border-b border-rose-200 bg-rose-50/60 px-4 py-3">
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Why are you rejecting this batch?"
                            className="min-w-[200px] flex-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-rose-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={rejectBusy}
                            onClick={() => handleRejectSubmit(batch.id)}
                            className="taste-btn rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            {rejectBusy
                              ? "Crediting..."
                              : `Confirm Credit (${formatUsd(batch.billable_count * 50)})`}
                          </button>
                        </div>
                      )}

                      <div className="max-h-[340px] divide-y divide-zinc-100 overflow-y-auto overscroll-contain">
                        {!detail ? (
                          <p className="p-4 text-xs text-zinc-400">
                            Loading items...
                          </p>
                        ) : (
                          detail.task_items.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                {item.media_url && (
                                  <Image
                                    src={item.media_url}
                                    alt={item.prompt_text}
                                    width={80}
                                    height={44}
                                    unoptimized
                                    className="h-11 w-20 shrink-0 rounded border border-zinc-200 bg-white object-cover"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-zinc-800">
                                    {item.prompt_text}
                                  </p>
                                  {item.is_gold && (
                                    <span className="mt-0.5 inline-block text-[11px] font-medium text-amber-700">
                                      Benchmark · Expected: {item.expected_label}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`rounded-md px-2 py-0.5 font-mono text-[11px] ${
                                  !item.submitted_label
                                    ? "text-zinc-400"
                                    : item.is_gold &&
                                        item.submitted_label !==
                                          item.expected_label
                                      ? "bg-rose-100 text-rose-800"
                                      : "border border-zinc-200 bg-zinc-50 text-zinc-800"
                                }`}
                              >
                                {item.submitted_label || "Pending"}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      {activeTab === "billing" && (
        <BillingLedgerPanel
          summary={summary}
          onRefresh={loadWorkspace}
          onFinalizeInvoice={handleFinalizeInvoice}
          finalizing={finalizing}
          hasUninvoicedVerified={hasUninvoicedVerified}
        />
      )}

      {activeTab === "api" && org && (
        <DeveloperApiPanel organizationId={org.id} />
      )}

      {showCreateModal && org && (
        <CreateBatchModal
          organizationId={org.id}
          onClose={() => setShowCreateModal(false)}
          onCreated={loadWorkspace}
        />
      )}
    </main>
  );
}

export default function ClientPortalPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-5xl px-6 py-10 text-xs text-zinc-400">
          Loading Client Portal...
        </main>
      }
    >
      <ClientPortalInner />
    </Suspense>
  );
}
