"use client";

import { useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";

type SimChoice = "Urgent Fraud" | "General Support";

export function LiveQaSimulator() {
  const [goldChoice, setGoldChoice] = useState<SimChoice>("Urgent Fraud");
  const [rejected, setRejected] = useState(false);

  const qaPassed = goldChoice === "Urgent Fraud";
  const billableUnits = qaPassed ? 2 : 0;
  const chargeUsd = qaPassed ? (rejected ? "$0.00" : "$1.00") : "$0.00";

  function handleSelect(choice: SimChoice) {
    setGoldChoice(choice);
    setRejected(false);
  }

  return (
    <div className="liquid-glass overflow-hidden rounded-2xl">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-950/8 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xs font-medium text-zinc-500">
            BATCH-104
          </span>
          <span className="text-zinc-300">/</span>
          <span className="text-sm font-semibold text-zinc-950">
            Fintech Support Triage
          </span>
        </div>

        {qaPassed ? (
          rejected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-700/20 bg-amber-50/90 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
              Credit Note Issued
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50/90 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              QA Passed · 100%
            </span>
          )
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-700/20 bg-rose-50/90 px-2.5 py-0.5 text-xs font-medium text-rose-800">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
            QA Blocked · 0%
          </span>
        )}
      </div>

      {/* Two-Column Console Body */}
      <div className="grid divide-y divide-zinc-950/8 sm:grid-cols-[1.15fr_1fr] sm:divide-x sm:divide-y-0">
        {/* Left: Benchmark Item & Annotator Label */}
        <div className="flex flex-col justify-between gap-5 p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span className="font-medium uppercase tracking-wider">
                Gold Benchmark Item
              </span>
              <span className="font-mono">3 items · 1 hidden</span>
            </div>

            <div className="rounded-xl border border-zinc-950/10 bg-white/75 p-4">
              <p className="text-[14px] leading-relaxed text-zinc-900">
                &ldquo;Someone tried 4 unauthorized transactions on my card 5
                minutes ago — freeze my account!&rdquo;
              </p>

              <div className="mt-3 flex items-center justify-between border-t border-zinc-950/8 pt-2.5 text-xs">
                <span className="text-zinc-500">Expected label</span>
                <span className="font-medium text-zinc-950">Urgent Fraud</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-600">
                Annotator submission
              </span>
              <span className="text-zinc-400">Select to test gate</span>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-950/10 bg-white/55 p-1">
              {(["Urgent Fraud", "General Support"] as const).map((opt) => {
                const active = goldChoice === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelect(opt)}
                    className={`taste-btn flex items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-all ${
                      active
                        ? "vl-btn-primary shadow-xs"
                        : "text-zinc-700 hover:bg-white/80 hover:text-zinc-950"
                    }`}
                  >
                    <span>{opt}</span>
                    {active &&
                      (opt === "Urgent Fraud" ? (
                        <Check className="h-3.5 w-3.5 shrink-0 opacity-90" />
                      ) : (
                        <X className="h-3.5 w-3.5 shrink-0 opacity-90" />
                      ))}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Stripe Settlement Ledger */}
        <div className="flex flex-col justify-between gap-5 bg-white/35 p-5">
          <div className="space-y-4">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                Net Settlement
              </span>
              <span
                className={`font-mono text-3xl font-semibold tracking-tight tabular-nums ${
                  qaPassed && !rejected ? "text-zinc-950" : "text-emerald-700"
                }`}
              >
                {chargeUsd}
              </span>
            </div>

            <div className="divide-y divide-zinc-950/8 rounded-xl border border-zinc-950/10 bg-white/75 px-3.5 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-zinc-500">Gold check</span>
                <span
                  className={`font-medium ${
                    qaPassed ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {qaPassed ? "1 / 1 matched" : "0 / 1 failed"}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-zinc-500">Billable items</span>
                <span className="font-mono font-medium text-zinc-950 tabular-nums">
                  {qaPassed ? `${billableUnits} × $0.50` : "0 × $0.50"}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-zinc-500">Stripe meter</span>
                <span className="font-mono text-zinc-900 tabular-nums">
                  {qaPassed ? `+${billableUnits} units` : "0 (gated)"}
                </span>
              </div>

              {rejected && qaPassed && (
                <div className="flex items-center justify-between py-2.5 font-medium text-amber-800">
                  <span>Credit note</span>
                  <span className="font-mono tabular-nums">-$1.00</span>
                </div>
              )}
            </div>
          </div>

          {qaPassed ? (
            <button
              type="button"
              onClick={() => setRejected((prev) => !prev)}
              className="taste-btn inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-950/12 bg-white/80 px-3 py-2 text-[13px] font-medium text-zinc-800 hover:bg-white hover:text-zinc-950"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {rejected ? "Reset credit note" : "Issue client credit note"}
            </button>
          ) : (
            <p className="rounded-lg border border-zinc-950/10 bg-white/70 px-3 py-2 text-center text-xs font-medium text-zinc-700">
              Gate failed — $0.00 billed to Stripe.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
