"use client";

import { useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { formatUsd, type BillingSummary } from "@/lib/api";

interface BillingLedgerPanelProps {
  summary: BillingSummary | null;
  onRefresh: () => void;
  onFinalizeInvoice: () => Promise<void>;
  finalizing: boolean;
  hasUninvoicedVerified: boolean;
}

type LedgerTab = "invoices" | "credits" | "webhooks";

export function BillingLedgerPanel({
  summary,
  onRefresh,
  onFinalizeInvoice,
  finalizing,
  hasUninvoicedVerified,
}: BillingLedgerPanelProps) {
  const [tab, setTab] = useState<LedgerTab>("invoices");
  const [syncing, setSyncing] = useState(false);

  function handleSyncClick() {
    setSyncing(true);
    onRefresh();
    setTimeout(() => setSyncing(false), 650);
  }

  if (!summary) {
    return (
      <div className="py-8 text-center text-[13px] text-zinc-600">
        Loading billing activity...
      </div>
    );
  }

  const { stripe, credit_notes_ledger, recent_webhooks } = summary;

  const tabs: Array<{ id: LedgerTab; label: string; count: number }> = [
    { id: "invoices", label: "Invoices", count: stripe.invoices.length },
    { id: "credits", label: "Credit Notes", count: credit_notes_ledger.length },
    { id: "webhooks", label: "Stripe Events", count: recent_webhooks.length },
  ];

  return (
    <section className="liquid-glass min-w-0 rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/60 px-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative py-3.5 text-[13px] font-medium transition-colors ${
                  active
                    ? "text-zinc-950"
                    : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                {t.label}
                <span className="ml-1.5 font-mono text-[11px] text-zinc-500">
                  {t.count}
                </span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-zinc-950" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 py-2.5">
          {hasUninvoicedVerified && (
            <button
              type="button"
              onClick={onFinalizeInvoice}
              disabled={finalizing}
              className="taste-btn rounded-lg border border-zinc-900 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {finalizing ? "Creating Invoice..." : "Generate Invoice Now"}
            </button>
          )}
          <button
            type="button"
            onClick={handleSyncClick}
            className="group inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 transition-transform duration-500 ${
                syncing ? "animate-spin" : "group-hover:rotate-90"
              }`}
            />
            Sync
          </button>
        </div>
      </div>

      {stripe.stripe_error && (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-800">
          {stripe.stripe_error}
        </div>
      )}

      <div className="p-5">
        {tab === "invoices" && (
          <div className="flex flex-col gap-5">
            <div className="grid gap-6 border-b border-zinc-100 pb-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-zinc-600">Upcoming Monthly Bill</p>
                <p className="mt-1 font-mono text-xl font-semibold text-zinc-950">
                  {stripe.upcoming_invoice?.amount_due != null
                    ? formatUsd(stripe.upcoming_invoice.amount_due)
                    : formatUsd(summary.local_metrics.estimated_verified_cents)}
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  {stripe.upcoming_invoice
                    ? "Live Stripe invoice preview"
                    : "Estimated from verified batches"}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-zinc-600">
                  Available Credit on Stripe
                </p>
                <p className="mt-1 font-mono text-xl font-semibold text-zinc-950">
                  {stripe.customer_balance_cents < 0
                    ? formatUsd(Math.abs(stripe.customer_balance_cents))
                    : "$0.00"}
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Automatically deducted from your next invoice
                </p>
              </div>
            </div>

            {stripe.invoices.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-zinc-600">
                No finalized invoices yet. After a batch passes quality check,
                click &ldquo;Generate Invoice Now&rdquo; above to create one on
                Stripe.
              </p>
            ) : (
              <div className="max-h-[320px] divide-y divide-zinc-100 overflow-y-auto overscroll-contain pr-1">
                {stripe.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]"
                  >
                    <div>
                      <p className="font-medium text-zinc-900">
                        {inv.number || inv.id}
                      </p>
                      <p className="text-xs capitalize text-zinc-500">
                        {inv.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono font-medium text-zinc-900">
                        {formatUsd(inv.amount_paid || inv.amount_due)}
                      </span>
                      {inv.hosted_invoice_url && (
                        <a
                          href={inv.hosted_invoice_url}
                          target="_blank"
                          rel="noreferrer"
                          className="group inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                        >
                          View Invoice
                          <ExternalLink className="h-3 w-3 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "credits" && (
          <div>
            {credit_notes_ledger.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-zinc-600">
                No credits issued yet. If you reject a delivered batch above,
                its Stripe Credit Note appears here.
              </p>
            ) : (
              <div className="max-h-[320px] divide-y divide-zinc-100 overflow-y-auto overscroll-contain pr-1">
                {credit_notes_ledger.map((cn) => (
                  <div
                    key={cn.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]"
                  >
                    <div>
                      <p className="font-medium text-zinc-900">{cn.reason}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-600">
                        {cn.stripe_credit_note_id}
                        {cn.stripe_invoice_id ? ` · ${cn.stripe_invoice_id}` : ""}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-amber-700">
                      +{formatUsd(cn.amount_cents)} credit
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "webhooks" && (
          <div>
            {recent_webhooks.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-zinc-600">
                No Stripe webhook events received yet. Complete a test payment
                to see real-time updates here.
              </p>
            ) : (
              <div className="max-h-[360px] divide-y divide-zinc-100 overflow-y-auto overscroll-contain pr-1">
                {recent_webhooks.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]"
                  >
                    <div>
                      <p className="font-mono text-xs font-medium text-zinc-900">
                        {evt.event_type}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {evt.summary}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-600">
                      {new Date(evt.processed_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
