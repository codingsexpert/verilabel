import Link from "next/link";
import { ArrowRight, Download } from "lucide-react";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-5 py-12 sm:px-8 lg:py-16">
      <section className="grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
        <div className="flex flex-col gap-6 lg:col-span-5">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-[46px] sm:leading-[1.06]">
              Pay for verified labels. Nothing else.
            </h1>
            <p className="mt-4 text-[16px] leading-relaxed text-slate-600">
              Lock hidden benchmark answers inside every batch. Accurate work
              bills{" "}
              <span className="font-semibold text-slate-950 tabular-nums">
                $0.50
              </span>{" "}
              per label through Stripe; failed batches cost{" "}
              <span className="font-semibold text-slate-950 tabular-nums">
                $0.00
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/client"
              className="taste-btn group inline-flex items-center gap-2 rounded-lg bg-slate-950 px-5 py-2.5 text-[13px] font-medium text-white shadow-sm hover:bg-slate-800"
            >
              Open Client Portal
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/workbench"
              className="taste-btn inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-[13px] font-medium text-slate-800 shadow-2xs hover:border-slate-300 hover:bg-slate-50"
            >
              Team Workbench
            </Link>
            <a
              href="/VeriLabel_Hackathon_Deck.pptx"
              download="VeriLabel_Hackathon_Deck.pptx"
              className="taste-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-600 hover:text-slate-950"
            >
              <Download className="h-3.5 w-3.5" />
              Deck
            </a>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-slate-200/90 pt-5">
            <div>
              <p className="font-mono text-lg font-semibold text-slate-950 tabular-nums">
                $0.50
              </p>
              <p className="text-xs text-slate-500">Per verified label</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                ≥ 80%
              </p>
              <p className="text-xs text-slate-500">Gold QA gate</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-slate-950 tabular-nums">
                $0.00
              </p>
              <p className="text-xs text-slate-500">On failed batches</p>
            </div>
          </div>
        </div>

        {/* Right Column: Live Quality-to-Billing Architecture Diagram */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_10px_32px_rgba(15,23,42,0.06)] sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-950">
                  How quality controls every dollar
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  CSV / JSON batch → Hidden Gold QA Gate → Stripe Billing API
                </p>
              </div>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-800">
                Live Architecture
              </span>
            </div>

            <div className="mt-6 flex flex-col gap-4">
              <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
                {/* Input Node */}
                <div className="taste-card rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    1. Input Batch
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-950">
                    Tasks + Hidden Gold
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Annotators label with Gemini AI assist. Gold checks stay
                    invisible.
                  </p>
                </div>

                {/* Pulsing Connector */}
                <div className="hidden items-center justify-center sm:flex">
                  <svg width="36" height="16" viewBox="0 0 36 16" fill="none">
                    <path
                      d="M0 8H32"
                      stroke="#0f172a"
                      strokeWidth="1.5"
                      className="animate-flow-line"
                    />
                    <path
                      d="M28 4L34 8L28 12"
                      stroke="#0f172a"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                {/* Processor Node */}
                <div className="taste-card rounded-xl border border-slate-900 bg-slate-950 p-4 text-white shadow-sm">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-emerald-400">
                    2. QA Processor
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    Gold QA Gate (≥ 80%)
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Verifies benchmark accuracy before any Stripe event fires.
                  </p>
                </div>
              </div>

              {/* 3 Outcome Lanes */}
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="taste-card rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-950">
                      Pass
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                      +$0.50/ea
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-emerald-800">
                    Reports verified non-gold labels to Stripe Billing Meter.
                  </p>
                </div>

                <div className="taste-card rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-rose-950">
                      Fail
                    </span>
                    <span className="font-mono text-xs font-semibold text-rose-700 tabular-nums">
                      $0.00
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-rose-800">
                    Below 80% Gold score hard-blocks billing automatically.
                  </p>
                </div>

                <div className="taste-card rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-amber-950">
                      Reject
                    </span>
                    <span className="font-mono text-xs font-semibold text-amber-700">
                      Credit Note
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-amber-800">
                    Post-delivery rejection issues instant Stripe Credit Note.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
