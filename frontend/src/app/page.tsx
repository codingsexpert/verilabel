import Link from "next/link";
import {
  ArrowRight,
  Download,
  ReceiptText,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { VeriLabelPreviewStage } from "@/components/stageshow/VeriLabelPreviewStage";

const ECONOMICS = [
  {
    value: "$0.50",
    label: "Per verified non-gold label",
    tone: "text-zinc-950",
  },
  {
    value: "≥ 80%",
    label: "Gold benchmark QA threshold",
    tone: "text-teal-700",
  },
  {
    value: "$0.00",
    label: "Charged on failed batches",
    tone: "text-rose-700",
  },
  {
    value: "Auto",
    label: "Stripe Credit Notes on reject",
    tone: "text-zinc-950",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-12 px-5 py-12 sm:px-6">
      <section className="flex flex-col gap-6">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700">
          <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
          Stripe Billing Meters · Gemini AI · Hidden Gold QA Gate
        </div>

        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-950 sm:text-[40px] sm:leading-[1.12]">
            Pay only for data labels that pass quality checks.
          </h1>
          <p className="mt-3.5 text-[15px] leading-relaxed text-zinc-600">
            AI teams send labelling batches with hidden benchmark answers.
            Batches that fail accuracy cost{" "}
            <span className="font-semibold text-zinc-950 tabular-nums">$0.00</span>,
            and rejected deliveries turn into automatic Stripe credits on your
            next invoice.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/client"
            className="group inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2.5 text-[13px] font-medium text-white shadow-xs transition-all duration-150 hover:bg-zinc-800"
          >
            Open Client Portal
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
          <Link
            href="/workbench"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-[13px] font-medium text-zinc-800 transition-colors duration-150 hover:border-zinc-300 hover:bg-zinc-50"
          >
            Open Team Workbench
          </Link>
          <a
            href="/VeriLabel_Hackathon_Deck.pptx"
            download="VeriLabel_Hackathon_Deck.pptx"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950"
          >
            <Download className="h-3.5 w-3.5" />
            Download Deck
          </a>
        </div>

        <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200/70 gap-px sm:grid-cols-4">
          {ECONOMICS.map((item) => (
            <div key={item.label} className="bg-white px-4 py-3.5">
              <p className={`font-mono text-lg font-semibold tabular-nums ${item.tone}`}>
                {item.value}
              </p>
              <p className="mt-0.5 text-xs text-zinc-600">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 transition-colors duration-150 hover:border-zinc-300">
          <div className="flex items-center justify-between">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-900">
              <UploadCloud className="h-4 w-4" />
            </span>
            <span className="font-mono text-xs font-medium text-teal-700">01</span>
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-950">
            Subscribe & send a batch
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-600">
            Connect a card via Stripe Checkout ($0.50 per verified label) and
            lock 1–2 hidden benchmark checks inside each batch.
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 transition-colors duration-150 hover:border-zinc-300">
          <div className="flex items-center justify-between">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="font-mono text-xs font-medium text-teal-700">02</span>
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-950">
            Team labels & quality gate runs
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-600">
            Annotators label text, RLHF, or images with Gemini AI assist.
            Passing batches bill via Stripe Meters; failing batches stop at $0.
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 transition-colors duration-150 hover:border-zinc-300">
          <div className="flex items-center justify-between">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-900">
              <ReceiptText className="h-4 w-4" />
            </span>
            <span className="font-mono text-xs font-medium text-teal-700">03</span>
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-950">
            Download or reject for credit
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-600">
            Export verified labels as JSON or CSV. If any delivered batch fails
            audit later, reject it to issue an instant Stripe Credit Note.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs text-zinc-600">
          <span className="font-medium text-zinc-800">
            How billing reacts to quality
          </span>
          <span className="font-mono tabular-nums">$0.50 / verified label</span>
        </div>
        <VeriLabelPreviewStage />
      </section>
    </main>
  );
}
