import Link from "next/link";
import { ArrowRight, Check, Download } from "lucide-react";
import { VeriLabelPreviewStage } from "@/components/stageshow/VeriLabelPreviewStage";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-12 px-5 py-10 sm:px-8 lg:py-14">
      {/* Asymmetric Above-the-Fold Product Hero */}
      <section className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col gap-6 lg:col-span-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Quality-Gated AI Data Labelling
            </p>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-tight text-slate-950 sm:text-[42px] sm:leading-[1.1]">
              Stop paying for noisy AI training data.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
              Embed hidden benchmark checks inside every labelling batch.
              Verified batches bill{" "}
              <span className="font-semibold text-slate-900 tabular-nums">
                $0.50/label
              </span>{" "}
              via Stripe Billing Meters; failing batches stop at{" "}
              <span className="font-semibold text-slate-900 tabular-nums">
                $0.00
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/client"
              className="group inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-[13px] font-medium text-white shadow-xs transition-all duration-150 hover:bg-slate-800"
            >
              Open Client Portal
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/workbench"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-medium text-slate-800 shadow-2xs transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50"
            >
              Team Workbench
            </Link>
            <a
              href="/VeriLabel_Hackathon_Deck.pptx"
              download="VeriLabel_Hackathon_Deck.pptx"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-950"
            >
              <Download className="h-3.5 w-3.5" />
              Deck
            </a>
          </div>

          <ul className="flex flex-col gap-2 border-t border-slate-200/80 pt-5 text-[13px] text-slate-600">
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Hidden Gold items stay invisible to annotators</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Gemini AI pre-labelling speeds up human review</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Rejected deliveries issue instant Stripe Credit Notes</span>
            </li>
          </ul>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-[0_8px_30px_rgb(15,23,42,0.06)]">
            <div className="flex items-center justify-between px-2.5 pb-2 text-[11px] font-medium text-slate-500">
              <span>Live QA & Stripe Meter Flow</span>
              <span className="font-mono tabular-nums text-slate-700">
                ≥ 80% Gold Gate
              </span>
            </div>
            <VeriLabelPreviewStage />
          </div>
        </div>
      </section>

      {/* Architectural Workflow Breakdown (No 01/02/03 boxes) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="grid divide-y divide-slate-200/80 md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-6">
            <p className="text-xs font-medium text-slate-500">Client Portal</p>
            <h2 className="mt-1 text-[15px] font-semibold text-slate-950">
              Upload datasets with hidden Gold checks
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
              Import CSV or JSON batches, connect a card via Stripe Checkout,
              and lock benchmark ground-truth answers that annotators never see.
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-slate-500">Team Workbench</p>
            <h2 className="mt-1 text-[15px] font-semibold text-slate-950">
              AI-assisted labelling & instant QA gate
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
              Annotators label text, safety, or image items with Gemini AI
              suggestions. Passing batches report verified units to Stripe
              Meters; failing batches bill $0.00.
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-slate-500">
              Automated Ledger
            </p>
            <h2 className="mt-1 text-[15px] font-semibold text-slate-950">
              Export clean data or trigger Credit Notes
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
              Download verified labels as JSON or CSV. If any delivered batch
              fails internal review later, one click issues a Stripe Credit
              Note.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
