"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  exportBatchUrl,
  fetchBatchCertificate,
  type BatchCertificate,
} from "@/lib/api";

function VerifyCertificateContent() {
  const params = useParams<{ batchId: string }>();
  const batchId = params?.batchId;
  const [cert, setCert] = useState<BatchCertificate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  useEffect(() => {
    if (!batchId) return;
    let active = true;
    fetchBatchCertificate(batchId)
      .then((data) => {
        if (active) setCert(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load quality certificate."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [batchId]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <div>
        <Link
          href="/client"
          className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-white/80"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Client Portal
        </Link>
      </div>

      {loading ? (
        <div className="liquid-glass rounded-2xl p-8 text-center text-sm text-zinc-600">
          Verifying dataset certificate...
        </div>
      ) : error || !cert ? (
        <div className="liquid-glass rounded-2xl p-8 text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-rose-600" />
          <h1 className="mt-3 text-lg font-semibold text-zinc-950">
            Certificate Not Found
          </h1>
          <p className="mt-1 text-xs text-zinc-600">
            {error || "This batch ID could not be verified."}
          </p>
        </div>
      ) : (
        <section className="liquid-glass rounded-2xl p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/60 pb-6">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/55 px-3 py-1 text-[11px] font-medium text-zinc-800">
                {cert.verified ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                )}
                {cert.verified
                  ? "VeriLabel Quality Certified"
                  : `Status: ${cert.status}`}
              </div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-zinc-950">
                {cert.title}
              </h1>
              <p className="mt-1 text-xs text-zinc-600">
                Workspace:{" "}
                <span className="font-medium text-zinc-900">
                  {cert.organization_name}
                </span>{" "}
                · Type: <span className="font-mono">{cert.data_type}</span>
              </p>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Gold QA Score
              </p>
              <p
                className={`mt-1 font-mono text-3xl font-semibold tabular-nums ${
                  cert.verified ? "text-emerald-700" : "text-zinc-950"
                }`}
              >
                {cert.gold_accuracy_pct}%
              </p>
              <p className="text-[11px] text-zinc-600 tabular-nums">
                {cert.gold_passed_count}/{cert.gold_items_count} benchmarks passed
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/70 bg-white/45 p-3.5">
              <p className="text-[11px] font-medium text-zinc-500">
                Verified Labels
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                {cert.billable_count}
              </p>
            </div>
            <div className="rounded-xl border border-white/70 bg-white/45 p-3.5">
              <p className="text-[11px] font-medium text-zinc-500">
                Total Batch Items
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                {cert.total_items}
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-white/70 bg-white/45 p-3.5 sm:col-span-1">
              <p className="text-[11px] font-medium text-zinc-500">
                Verified At
              </p>
              <p className="mt-1 font-mono text-xs font-medium text-zinc-900">
                {cert.submitted_at
                  ? new Date(cert.submitted_at).toLocaleDateString()
                  : "Pending"}
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-white/70 bg-white/45 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                SHA-256 Dataset Fingerprint
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(cert.dataset_sha256);
                  setCopiedHash(true);
                  setTimeout(() => setCopiedHash(false), 1500);
                }}
                className="liquid-glass-pill inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-800 hover:bg-white/80"
              >
                {copiedHash ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedHash ? "Copied" : "Copy Hash"}
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-zinc-800">
              {cert.dataset_sha256.slice(0, 12)}••••••••
              {cert.dataset_sha256.slice(-8)} · Integrity Verified
            </p>
          </div>

          {cert.verified && (
            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/60 pt-5">
              <a
                href={exportBatchUrl(cert.batch_id, "jsonl")}
                download
                className="taste-btn inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                HuggingFace JSONL
              </a>
              <a
                href={exportBatchUrl(cert.batch_id, "csv")}
                download
                className="taste-btn liquid-glass-pill inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-white/80"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
              <a
                href={exportBatchUrl(cert.batch_id, "json")}
                download
                className="taste-btn liquid-glass-pill inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-white/80"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </a>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

export default function VerifyCertificatePage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
          <div className="liquid-glass rounded-2xl p-8 text-center text-sm text-zinc-600">
            Verifying dataset certificate...
          </div>
        </main>
      }
    >
      <VerifyCertificateContent />
    </Suspense>
  );
}
