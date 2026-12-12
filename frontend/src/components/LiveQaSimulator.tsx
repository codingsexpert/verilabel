"use client";

import { useState } from "react";
import { CheckCircle2, RotateCcw, ShieldAlert, Sparkles } from "lucide-react";

type SimChoice = "Urgent Fraud" | "General Support";

export function LiveQaSimulator() {
  const [goldChoice, setGoldChoice] = useState<SimChoice>("Urgent Fraud");
  const [rejected, setRejected] = useState(false);

  const qaPassed = goldChoice === "Urgent Fraud";
  const billableUnits = qaPassed ? 2 : 0;
  const chargeUsd = qaPassed ? (rejected ? "$0.00 net" : "$1.00") : "$0.00";

  function handleSelect(choice: SimChoice) {
    setGoldChoice(choice);
    setRejected(false);
  }

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_4px_12px_rgba(15,23,42,0.04),0_20px_48px_rgba(79,70,229,0.08)]">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-indigo-600" />
          <span className="text-xs font-semibold text-slate-900">
            Interactive Gold QA Simulator
          </span>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
          Click options to test billing
        </span>
      </div>

      <div className="grid divide-y divide-slate-100 sm:grid-cols-[1.15fr_1fr] sm:divide-x sm:divide-y-0">
        {/* Left: Interactive Hidden Gold Task */}
        <div className="flex flex-col justify-between gap-4 p-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Sample Batch · 3 Items
              </span>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200/70">
                1 Hidden Gold Trap
              </span>
            </div>

            <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <p className="text-xs font-medium text-slate-800 leading-relaxed">
                &ldquo;Someone tried 4 unauthorized transactions on my card 5
                minutes ago — freeze my account!&rdquo;
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                Expected Gold Answer:{" "}
                <span className="font-semibold text-slate-800">
                  Urgent Fraud
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              Simulate annotator label:
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["Urgent Fraud", "General Support"] as const).map((opt) => {
                const active = goldChoice === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelect(opt)}
                    className={`taste-btn rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all ${
                      active
                        ? opt === "Urgent Fraud"
                          ? "border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600"
                          : "border-rose-500 bg-rose-50/70 text-rose-950 ring-1 ring-rose-500"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Live Stripe Meter & QA Output */}
        <div className="flex flex-col justify-between gap-4 bg-slate-50/40 p-5">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                QA & Stripe Output
              </span>
              {qaPassed ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  100% Pass
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
                  <ShieldAlert className="h-3 w-3" />
                  0% Blocked
                </span>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-500">Stripe Charge</span>
                <span
                  className={`font-mono text-2xl font-semibold tabular-nums ${
                    qaPassed && !rejected
                      ? "text-slate-950"
                      : "text-emerald-700"
                  }`}
                >
                  {chargeUsd}
                </span>
              </div>

              <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
                <div className="flex justify-between text-slate-600">
                  <span>Stripe Meter Event</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {qaPassed ? `+${billableUnits} units` : "0 (blocked)"}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Gold Trap Fee</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    $0.00
                  </span>
                </div>
                {rejected && qaPassed && (
                  <div className="flex justify-between font-medium text-amber-700">
                    <span>Credit Note Issued</span>
                    <span className="font-mono tabular-nums">-$1.00</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {qaPassed ? (
            <button
              type="button"
              onClick={() => setRejected((prev) => !prev)}
              className={`taste-btn inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                rejected
                  ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  : "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100/70"
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {rejected
                ? "Reset Credit Note"
                : "Simulate Client Reject → Credit Note"}
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-[11px] font-medium text-rose-800">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              Client saved $1.00 automatically.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
