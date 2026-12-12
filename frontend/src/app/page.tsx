import Link from "next/link";
import { ArrowRight, Download } from "lucide-react";
import { VeriLabelPreviewStage } from "@/components/stageshow/VeriLabelPreviewStage";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-12 px-5 py-12 sm:px-6">
      <section className="flex flex-col gap-5">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
            Pay only for data labels that pass quality checks.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-zinc-600">
            AI teams send labelling batches with hidden benchmark answers.
            Batches that fail accuracy cost{" "}
            <span className="font-medium text-zinc-900">$0.00</span>, and
            rejected deliveries turn into automatic Stripe credits on your next
            invoice.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/client"
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800"
          >
            Open Client Portal
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/workbench"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-[13px] font-medium text-zinc-800 transition-colors hover:bg-zinc-50"
          >
            Open Team Workbench
          </Link>
          <a
            href="/VeriLabel_Hackathon_Deck.pptx"
            download="VeriLabel_Hackathon_Deck.pptx"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium text-zinc-500 hover:text-zinc-900"
          >
            <Download className="h-3.5 w-3.5" />
            Download Deck
          </a>
        </div>
      </section>

      {/* Simple 3-step explanation without heavy boxes */}
      <section className="grid gap-6 border-y border-zinc-200/80 py-7 sm:grid-cols-3">
        <div>
          <p className="font-mono text-xs font-medium text-teal-700">01</p>
          <h2 className="mt-1.5 text-sm font-semibold text-zinc-950">
            Subscribe & send a batch
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
            AI labs connect a card via Stripe Checkout ($0.50 per verified
            label) and lock 1–2 hidden benchmark checks inside each batch.
          </p>
        </div>

        <div>
          <p className="font-mono text-xs font-medium text-teal-700">02</p>
          <h2 className="mt-1.5 text-sm font-semibold text-zinc-950">
            Team labels & quality gate runs
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
            Annotators label text, RLHF, or images with AI assist. Passing
            batches bill via Stripe Meters; failing batches are blocked at $0.
          </p>
        </div>

        <div>
          <p className="font-mono text-xs font-medium text-teal-700">03</p>
          <h2 className="mt-1.5 text-sm font-semibold text-zinc-950">
            Download or reject for credit
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
            Export verified labels as JSON or CSV. If any delivered batch fails
            audit later, reject it to issue an instant Stripe Credit Note.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs text-zinc-500">
          <span className="font-medium text-zinc-700">
            How billing reacts to quality
          </span>
          <span className="font-mono">$0.50 / verified label</span>
        </div>
        <VeriLabelPreviewStage />
      </section>
    </main>
  );
}
