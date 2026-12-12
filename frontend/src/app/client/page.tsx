"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  Plus,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import {
  exportBatchUrl,
  fetchBatchClient,
  fetchBatches,
  fetchBillingSummary,
  fetchOrgs,
  finalizeDemoInvoice,
  formatUsd,
  rejectBatch,
  seedDemo,
  startStripeCheckout,
  syncStripeSession,
  type BatchClientDetail,
  type BatchSummary,
  type BillingSummary,
  type Organization,
} from "@/lib/api";
import { BillingLedgerPanel } from "@/components/client/BillingLedgerPanel";
import { CreateBatchModal } from "@/components/client/CreateBatchModal";
import { StatusBadge } from "@/components/client/StatusBadge";

function ClientPortalInner() {
  const searchParams = useSearchParams();
  const checkoutParam = searchParams.get("checkout");
  const sessionIdParam = searchParams.get("session_id");

  const [org, setOrg] = useState<Organization | null>(null);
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
    "Post-delivery audit found dialect labelling drift"
  );
  const [rejectBusy, setRejectBusy] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      let orgs = await fetchOrgs();
      if (orgs.length === 0) {
        await seedDemo(false);
        orgs = await fetchOrgs();
      }
      const primaryOrg = orgs[0] ?? null;
      setOrg(primaryOrg);
      if (primaryOrg) {
        const [batchList, billing] = await Promise.all([
          fetchBatches(primaryOrg.id),
          fetchBillingSummary(primaryOrg.id),
        ]);
        setBatches(batchList);
        setSummary(billing);
      }
    } catch (err) {
      setBanner({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not connect to FastAPI backend on port 8000.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      if (checkoutParam === "success" && sessionIdParam) {
        try {
          await syncStripeSession(sessionIdParam);
          if (active) {
            setBanner({
              tone: "success",
              text: "Stripe Checkout succeeded! Metered subscription is now active.",
            });
          }
        } catch (err) {
          if (active) {
            setBanner({
              tone: "warning",
              text:
                err instanceof Error
                  ? `Checkout returned, awaiting webhook sync: ${err.message}`
                  : "Checkout returned; awaiting webhook sync.",
            });
          }
        }
      } else if (checkoutParam === "canceled") {
        setBanner({
          tone: "warning",
          text: "Stripe Checkout was canceled — no card was charged and subscription remains inactive.",
        });
      }
      await loadWorkspace();
    }
    init();
    return () => {
      active = false;
    };
  }, [checkoutParam, sessionIdParam, loadWorkspace]);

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
            : "Failed to create Stripe Checkout Session.",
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
        text: "Demo batches reset cleanly for NovaVoice AI.",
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
          text: err instanceof Error ? err.message : "Failed to load batch items.",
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
        text: err instanceof Error ? err.message : "Failed to issue credit note.",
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
        text: `Finalized Stripe invoice ${res.invoice_id} (${res.status}) for ${res.batches_linked} verified batches.`,
      });
      await loadWorkspace();
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to finalize invoice.",
      });
    } finally {
      setFinalizing(false);
    }
  }

  const hasUninvoicedVerified = batches.some(
    (b) => b.status === "verified_billed" && !b.stripe_invoice_id
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8">
      {banner && (
        <div
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-xs ${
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
          <span className="leading-relaxed">{banner.text}</span>
        </div>
      )}

      {/* Workspace & Subscription Header */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950">
              {org ? org.name : "Client Workspace"}
            </h1>
            {org && <StatusBadge status={org.subscription_status} />}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {org
              ? `${org.email} · Region: ${org.country} · Stripe Customer: ${org.stripe_customer_id ?? "Created on Checkout"}`
              : "Loading workspace..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo
          </button>

          {org && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <Plus className="h-3.5 w-3.5" />
              New Batch
            </button>
          )}

          <button
            type="button"
            onClick={handleCheckout}
            disabled={checkoutBusy || !org}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <CreditCard className="h-3.5 w-3.5" />
            {checkoutBusy
              ? "Opening Checkout..."
              : org?.subscription_status === "active"
                ? "Manage / Re-Checkout ($0.50/label)"
                : "Subscribe via Stripe ($0.50/label)"}
          </button>
        </div>
      </section>

      {/* Key Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">
            QA-Verified Billable Labels
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-zinc-950">
            {summary?.local_metrics.verified_billable_labels ?? 0}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Est. charge:{" "}
            <span className="font-mono font-medium text-zinc-800">
              {formatUsd(summary?.local_metrics.estimated_verified_cents ?? 0)}
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">
            QA-Blocked Batches
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-zinc-950">
            {summary?.local_metrics.blocked_batches_count ?? 0}
          </p>
          <p className="mt-1 text-xs text-emerald-700">
            $0.00 billed for failed Gold checks
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">
            Credits Issued (Rejected)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-zinc-950">
            {formatUsd(summary?.local_metrics.issued_credits_cents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Applied to next Stripe invoice
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">
            Stripe Meter Reported Units
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-zinc-950">
            {summary?.stripe.meter_reported_units != null
              ? summary.stripe.meter_reported_units
              : "—"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {summary?.stripe.connected
              ? "Synced from Stripe Billing Meter"
              : "Connect Stripe test keys to sync live"}
          </p>
        </div>
      </section>

      {/* Batches & QA Audit Table */}
      <section className="rounded-2xl border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">
              Labelling Batches & Quality Audit
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Label pending batches in the{" "}
              <Link
                href="/workbench"
                className="font-medium text-teal-700 hover:underline"
              >
                Annotator Workbench
              </Link>
              , then audit or reject delivered batches here.
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-500">
            {batches.length} batches
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            Loading batches...
          </div>
        ) : (
          <div className="divide-y divide-zinc-200">
            {batches.map((batch) => {
              const isExpanded = expandedBatchId === batch.id;
              const detail = batchDetails[batch.id];
              const isRejecting = rejectingId === batch.id;

              return (
                <div key={batch.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-sm font-medium text-zinc-950">
                          {batch.title}
                        </h3>
                        <StatusBadge status={batch.status} />
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
                        <span>
                          Items: <strong className="text-zinc-800">{batch.total_items}</strong>
                        </span>
                        <span>
                          Gold QA:{" "}
                          <strong className="font-mono text-zinc-800">
                            {batch.submitted_at
                              ? `${batch.gold_passed_count}/${batch.gold_items_count}`
                              : `0/${batch.gold_items_count} hidden`}
                          </strong>
                        </span>
                        <span>
                          Billable:{" "}
                          <strong className="font-mono text-zinc-800">
                            {batch.billable_count} ({formatUsd(batch.billable_count * 50)})
                          </strong>
                        </span>
                        {batch.stripe_meter_event_id && (
                          <span className="font-mono text-[11px] text-zinc-400">
                            Meter ID: {batch.stripe_meter_event_id}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {batch.status === "verified_billed" && (
                        <>
                          <a
                            href={exportBatchUrl(batch.id, "json")}
                            download
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            JSON
                          </a>
                          <a
                            href={exportBatchUrl(batch.id, "csv")}
                            download
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            CSV
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              setRejectingId(isRejecting ? null : batch.id)
                            }
                            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                          >
                            Reject & Credit
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleInspect(batch.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                      >
                        {isExpanded ? "Hide Items" : "Inspect"}
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isRejecting && (
                    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Reason for rejecting delivered batch..."
                        className="min-w-[240px] flex-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-rose-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={rejectBusy}
                        onClick={() => handleRejectSubmit(batch.id)}
                        className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {rejectBusy
                          ? "Issuing Credit Note..."
                          : `Confirm Reject (-${formatUsd(batch.billable_count * 50)})`}
                      </button>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-4 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
                      {!detail ? (
                        <p className="p-4 text-xs text-zinc-500">
                          Loading task items...
                        </p>
                      ) : (
                        <div className="divide-y divide-zinc-200">
                          {detail.task_items.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                {item.media_url && (
                                  <Image
                                    src={item.media_url}
                                    alt={item.prompt_text}
                                    width={96}
                                    height={52}
                                    unoptimized
                                    className="h-13 w-24 shrink-0 rounded-lg border border-zinc-200 bg-white object-cover"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-zinc-900">
                                    {item.prompt_text}
                                  </p>
                                  {item.is_gold && (
                                    <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900">
                                      Gold Benchmark · Expected:{" "}
                                      {item.expected_label}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="font-mono text-xs">
                                {item.submitted_label ? (
                                  <span
                                    className={`rounded-md px-2 py-1 ${
                                      item.is_gold &&
                                      item.submitted_label !==
                                        item.expected_label
                                        ? "bg-rose-100 text-rose-800"
                                        : "bg-white text-zinc-800 border border-zinc-200"
                                    }`}
                                  >
                                    {item.submitted_label}
                                  </span>
                                ) : (
                                  <span className="text-zinc-400">
                                    Unlabelled
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Live Stripe Ledger & Webhook Events */}
      <BillingLedgerPanel
        summary={summary}
        onRefresh={loadWorkspace}
        onFinalizeInvoice={handleFinalizeInvoice}
        finalizing={finalizing}
        hasUninvoicedVerified={hasUninvoicedVerified}
      />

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
        <main className="mx-auto max-w-6xl px-6 py-10 text-xs text-zinc-500">
          Loading Client Portal...
        </main>
      }
    >
      <ClientPortalInner />
    </Suspense>
  );
}
