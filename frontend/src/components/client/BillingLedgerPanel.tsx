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

  if (!summary) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-500">
        Loading Stripe billing ledger...
      </div>
    );
  }

  const { stripe, credit_notes_ledger, recent_webhooks } = summary;

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4">
        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab("invoices")}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              tab === "invoices"
                ? "bg-white text-zinc-950 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Invoices & Preview ({stripe.invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("credits")}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              tab === "credits"
                ? "bg-white text-zinc-950 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Credit Notes ({credit_notes_ledger.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("webhooks")}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              tab === "webhooks"
                ? "bg-white text-zinc-950 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Webhook Events ({recent_webhooks.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {hasUninvoicedVerified && (
            <button
              type="button"
              onClick={onFinalizeInvoice}
              disabled={finalizing}
              className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50"
            >
              {finalizing ? "Finalizing..." : "Finalize Cycle Invoice (Demo)"}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {stripe.stripe_error && (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-800">
          Stripe sync note: {stripe.stripe_error}
        </div>
      )}

      <div className="p-5">
        {tab === "invoices" && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <p className="text-xs font-medium text-zinc-500">
                  Upcoming Metered Invoice Preview
                </p>
                <p className="mt-1 font-mono text-xl font-semibold text-zinc-950">
                  {stripe.upcoming_invoice?.amount_due != null
                    ? formatUsd(stripe.upcoming_invoice.amount_due)
                    : formatUsd(summary.local_metrics.estimated_verified_cents)}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {stripe.upcoming_invoice
                    ? "Live Stripe Invoice Preview (processes meter usage asynchronously)"
                    : "Estimated from verified local batches until Stripe subscription activates"}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <p className="text-xs font-medium text-zinc-500">
                  Stripe Customer Credit Balance
                </p>
                <p className="mt-1 font-mono text-xl font-semibold text-zinc-950">
                  {stripe.customer_balance_cents < 0
                    ? `${formatUsd(Math.abs(stripe.customer_balance_cents))} credit`
                    : formatUsd(stripe.customer_balance_cents)}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Automatically deducted from the next finalized Stripe invoice.
                </p>
              </div>
            </div>

            {stripe.invoices.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-500">
                No finalized Stripe invoices yet. Submit a passing batch and click
                &ldquo;Finalize Cycle Invoice (Demo)&rdquo; to generate one.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200">
                {stripe.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-medium text-zinc-900">
                        {inv.number || inv.id}
                      </p>
                      <p className="mt-0.5 text-zinc-500">
                        Status: <span className="font-medium">{inv.status}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono font-semibold text-zinc-900">
                        {formatUsd(inv.amount_paid || inv.amount_due)}
                      </span>
                      {inv.hosted_invoice_url && (
                        <a
                          href={inv.hosted_invoice_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                        >
                          Stripe Invoice
                          <ExternalLink className="h-3 w-3" />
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
              <p className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-500">
                No credit notes issued yet. Reject a delivered batch in the audit
                table above to trigger a Stripe Credit Note.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200">
                {credit_notes_ledger.map((cn) => (
                  <div
                    key={cn.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-medium text-zinc-900">
                        {cn.stripe_credit_note_id}
                      </p>
                      <p className="mt-0.5 text-zinc-600">{cn.reason}</p>
                      {cn.stripe_invoice_id && (
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
                          Invoice: {cn.stripe_invoice_id}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm font-semibold text-amber-700">
                        -{formatUsd(cn.amount_cents)}
                      </p>
                      <p className="mt-0.5 text-[11px] uppercase tracking-wide text-zinc-500">
                        {cn.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "webhooks" && (
          <div>
            {recent_webhooks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-500">
                No webhook events recorded yet. Run{" "}
                <code className="font-mono text-zinc-700">
                  stripe listen --forward-to http://localhost:8000/api/webhooks/stripe
                </code>{" "}
                and trigger a test payment to watch live updates.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200">
                {recent_webhooks.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-medium text-zinc-900">
                        {evt.event_type}
                      </p>
                      <p className="mt-0.5 text-zinc-600">{evt.summary}</p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-zinc-400">
                      <p>{evt.id}</p>
                      <p>{new Date(evt.processed_at).toLocaleTimeString()}</p>
                    </div>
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
