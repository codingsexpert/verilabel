"use client";

import { useEffect, useState } from "react";
import { VeriLabelPreviewStage } from "@/components/stageshow/VeriLabelPreviewStage";
import { fetchHealthStatus, type HealthStatus } from "@/lib/api";

export default function Home() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    fetchHealthStatus().then((data) => {
      setHealth(data);
      setChecked(true);
    });
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
            Make It Count · Track 1 Usage-Based
          </span>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950">
            VeriLabel
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-600">
            Quality-gated AI data labelling for global AI labs. Bill only for
            verified labels via Stripe Meters, and automatically issue Stripe
            Credit Notes for rejected batches.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${
              health
                ? "bg-emerald-500"
                : checked
                  ? "bg-amber-500"
                  : "bg-zinc-300"
            }`}
          />
          <span className="font-medium text-zinc-800">
            {health
              ? "FastAPI Backend Online"
              : checked
                ? "FastAPI Offline (start port 8000)"
                : "Checking Backend..."}
          </span>
        </div>
      </header>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-700">
            Interactive Billing Flow Preview (Stageshow Kit)
          </h2>
          <span className="font-mono text-xs text-zinc-500">
            $0.50 / verified label
          </span>
        </div>
        <VeriLabelPreviewStage />
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 p-5">
          <h3 className="text-base font-semibold text-zinc-900">
            Client Portal (US / EU AI Lab)
          </h3>
          <p className="mt-1 text-sm text-zinc-600">
            Subscribe via Stripe Hosted Checkout, launch labelling batches with
            hidden Gold items, and audit or reject deliveries with instant
            Stripe Credit Notes.
          </p>
          <p className="mt-3 text-xs font-medium text-zinc-400">
            Coming in Phase 4 (/client)
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 p-5">
          <h3 className="text-base font-semibold text-zinc-900">
            Annotator Workbench (Indian Team)
          </h3>
          <p className="mt-1 text-sm text-zinc-600">
            Rapid multilingual classification and RLHF ranking queue guarded by
            the automated Gold-Set Quality Gate before any Stripe meter event
            fires.
          </p>
          <p className="mt-3 text-xs font-medium text-zinc-400">
            Coming in Phase 5 (/workbench)
          </p>
        </div>
      </section>
    </main>
  );
}
