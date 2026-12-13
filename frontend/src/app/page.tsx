import Link from "next/link";
import { ArrowRight, Download } from "lucide-react";
import { LiveQaSimulator } from "@/components/LiveQaSimulator";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center gap-8 px-4 py-8 sm:gap-12 sm:px-8 lg:py-16">
      <section className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="flex min-w-0 flex-col gap-5 sm:gap-6 lg:col-span-5">
          <div>
            <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-zinc-800 sm:text-xs">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              Stripe Billing Meters · Gemini AI · Gold QA
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-[46px] sm:leading-[1.06]">
              Verify AI labels{" "}
              <span className="animate-text-shimmer">
                before Stripe bills a cent.
              </span>
            </h1>
            <p className="mt-4 text-[16px] leading-relaxed text-zinc-600">
              Embed hidden benchmark checks inside every dataset. Verified work
              bills{" "}
              <span className="font-semibold text-zinc-950 tabular-nums">
                $0.50
              </span>{" "}
              per label; failed batches cost{" "}
              <span className="font-semibold text-zinc-950 tabular-nums">
                $0.00
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/client"
              className="taste-btn group inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-[13px] font-medium text-white shadow-sm hover:bg-zinc-800"
            >
              Open Client Portal
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/workbench"
              className="taste-btn liquid-glass-pill inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-[13px] font-medium text-zinc-900 hover:bg-white/80"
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

          <div className="grid grid-cols-3 gap-3 border-t border-slate-200/90 pt-5 sm:gap-4">
            <div className="min-w-0">
              <p className="font-mono text-base font-semibold text-slate-950 tabular-nums sm:text-lg">
                $0.50
              </p>
              <p className="text-[11px] text-slate-500 sm:text-xs">Per verified label</p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-base font-semibold text-emerald-700 tabular-nums sm:text-lg">
                ≥ 80%
              </p>
              <p className="text-[11px] text-slate-500 sm:text-xs">Gold QA gate</p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-base font-semibold text-slate-950 tabular-nums sm:text-lg">
                $0.00
              </p>
              <p className="text-[11px] text-slate-500 sm:text-xs">On failed batches</p>
            </div>
          </div>
        </div>

        {/* Right Column: Real Interactive QA & Stripe Simulator */}
        <div className="min-w-0 lg:col-span-7">
          <LiveQaSimulator />
        </div>
      </section>
    </main>
  );
}
