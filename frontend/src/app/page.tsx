import Link from "next/link";
import { Download } from "lucide-react";
import { VeriLabelPreviewStage } from "@/components/stageshow/VeriLabelPreviewStage";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-6 py-10">
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
            Make It Count · Track 1 Usage-Based
          </span>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950">
            Quality-Gated AI Data Labelling
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-600">
            Global AI labs pay Indian labelling teams only for labels that pass
            automated Gold-Set quality checks. Failed batches cost $0.00, and
            rejected batches automatically issue Stripe Credit Notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/client"
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            Open Client Portal
          </Link>
          <Link
            href="/workbench"
            className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
          >
            Open Workbench
          </Link>
          <a
            href="/VeriLabel_Hackathon_Deck.pptx"
            download="VeriLabel_Hackathon_Deck.pptx"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download PPT
          </a>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-700">
            Interactive Billing & Quality Gate Flow (Stageshow Kit)
          </h2>
          <span className="font-mono text-xs text-zinc-500">
            $0.50 / verified label
          </span>
        </div>
        <VeriLabelPreviewStage />
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/client"
          className="group rounded-2xl border border-zinc-200 bg-white p-5 transition-colors hover:border-teal-300"
        >
          <h3 className="text-base font-semibold text-zinc-950 group-hover:text-teal-800">
            Client Portal (US / EU AI Lab) →
          </h3>
          <p className="mt-1.5 text-sm text-zinc-600">
            Subscribe via Stripe Hosted Checkout, launch batches with hidden Gold
            benchmark items, inspect delivered labels, and reject bad batches for
            instant Stripe Credit Notes.
          </p>
        </Link>

        <Link
          href="/workbench"
          className="group rounded-2xl border border-zinc-200 bg-white p-5 transition-colors hover:border-teal-300"
        >
          <h3 className="text-base font-semibold text-zinc-950 group-hover:text-teal-800">
            Annotator Workbench (Indian Team) →
          </h3>
          <p className="mt-1.5 text-sm text-zinc-600">
            Rapid multilingual classification and RLHF ranking queue guarded by
            the automated Gold-Set Quality Gate before any Stripe meter event
            fires.
          </p>
        </Link>
      </section>
    </main>
  );
}
