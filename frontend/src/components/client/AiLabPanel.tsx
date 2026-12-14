"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Cpu,
  GitCompare,
  Layers,
  Play,
  Sparkles,
} from "lucide-react";

import {
  BatchAiEvalResult,
  BatchConsensusResult,
  BatchSemanticAuditResult,
  BatchSummary,
  fetchBatchSemanticAudit,
  runBatchAiEval,
  runBatchConsensus,
} from "@/lib/api";

interface AiLabPanelProps {
  batches: BatchSummary[];
}

export function AiLabPanel({ batches }: AiLabPanelProps) {
  const [selectedBatchId, setSelectedBatchId] = useState<string>(
    batches[0]?.id ?? ""
  );
  const [tab, setTab] = useState<"consensus" | "eval" | "semantic">("eval");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [consensus, setConsensus] = useState<BatchConsensusResult | null>(null);
  const [aiEval, setAiEval] = useState<BatchAiEvalResult | null>(null);
  const [semantic, setSemantic] = useState<BatchSemanticAuditResult | null>(
    null
  );

  const activeBatchId =
    batches.some((b) => b.id === selectedBatchId)
      ? selectedBatchId
      : batches[0]?.id ?? "";

  async function handleRun() {
    if (!activeBatchId) return;
    setBusy(true);
    setError(null);
    try {
      if (tab === "consensus") {
        const res = await runBatchConsensus(activeBatchId);
        setConsensus(res);
      } else if (tab === "eval") {
        const res = await runBatchAiEval(activeBatchId);
        setAiEval(res);
      } else {
        const res = await fetchBatchSemanticAudit(activeBatchId);
        setSemantic(res);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not run AI Lab check."
      );
    } finally {
      setBusy(false);
    }
  }

  if (batches.length === 0) return null;

  return (
    <section className="glass-card rounded-2xl p-5">
      <div className="flex items-center justify-between border-b border-white/60 pb-3.5">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-zinc-700" />
          <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
            AI Engineering Lab
          </h2>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          Evals · Kappa · Embeddings
        </span>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <select
          value={activeBatchId}
          onChange={(e) => {
            setSelectedBatchId(e.target.value);
            setConsensus(null);
            setAiEval(null);
            setSemantic(null);
          }}
          className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
        >
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title} ({b.total_items} items)
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleRun}
          disabled={busy || !activeBatchId}
          className="taste-btn inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
        >
          <Play className="h-3 w-3" />
          {busy ? "Running..." : "Run"}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-zinc-100/80 p-1 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => setTab("eval")}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
            tab === "eval"
              ? "bg-white text-zinc-950 shadow-2xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Sparkles className="h-3 w-3" />
          Gold Eval
        </button>
        <button
          type="button"
          onClick={() => setTab("consensus")}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
            tab === "consensus"
              ? "bg-white text-zinc-950 shadow-2xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <GitCompare className="h-3 w-3" />
          Kappa Jury
        </button>
        <button
          type="button"
          onClick={() => setTab("semantic")}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
            tab === "semantic"
              ? "bg-white text-zinc-950 shadow-2xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Layers className="h-3 w-3" />
          Dedup / Leak
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}

      {tab === "eval" && aiEval && (
        <div className="mt-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between text-[11px] text-zinc-600">
            <span>{aiEval.gold_items_count} Gold benchmarks tested</span>
            <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
              Winner: {aiEval.winner.toUpperCase()}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["gemini", "groq"] as const).map((key) => {
              const m = aiEval.models[key];
              if (!m) return null;
              return (
                <div
                  key={key}
                  className="rounded-xl border border-zinc-200/80 bg-white/80 p-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold capitalize text-zinc-900">
                      {key}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {m.latency_ms}ms
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-base font-semibold text-zinc-950">
                    {m.gold_accuracy_pct}%
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Macro-F1: {m.macro_f1} · {m.source}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "consensus" && consensus && (
        <div className="mt-3.5 space-y-2.5 text-xs">
          {consensus.total_checked === 0 ? (
            <p className="rounded-lg bg-zinc-50 px-3 py-2 text-zinc-600">
              Batch has no submitted labels yet. Submit labels on Workbench first.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-zinc-200/80 bg-white/80 p-2">
                  <p className="text-[10px] text-zinc-500">3-Way Agree</p>
                  <p className="font-mono text-sm font-semibold text-zinc-950">
                    {consensus.consensus_pct}%
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-white/80 p-2">
                  <p className="text-[10px] text-zinc-500">Human-Jury κ</p>
                  <p className="font-mono text-sm font-semibold text-zinc-950">
                    {consensus.human_vs_jury_kappa ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-white/80 p-2">
                  <p className="text-[10px] text-zinc-500">Model-Model κ</p>
                  <p className="font-mono text-sm font-semibold text-zinc-950">
                    {consensus.gemini_vs_groq_kappa ?? 0}
                  </p>
                </div>
              </div>
              {consensus.disputed_items.length > 0 ? (
                <div className="max-h-36 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                  {consensus.disputed_items.slice(0, 4).map((d) => (
                    <div
                      key={d.task_item_id}
                      className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px]"
                    >
                      <p className="truncate font-medium text-zinc-900">
                        {d.prompt_text}
                      </p>
                      <p className="mt-0.5 text-zinc-600">
                        Human: <b>{d.annotator_label}</b> · Gemini:{" "}
                        <b>{d.gemini_label ?? d.second_opinion_label}</b> · Groq:{" "}
                        <b>{d.groq_label ?? "—"}</b>
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-700">
                  <Activity className="h-3.5 w-3.5" />
                  Unanimous agreement across Human, Gemini, and Groq.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {tab === "semantic" && semantic && (
        <div className="mt-3.5 space-y-2.5 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-zinc-200/80 bg-white/80 p-2">
              <p className="text-[10px] text-zinc-500">Unique Clusters</p>
              <p className="font-mono text-sm font-semibold text-zinc-950">
                {semantic.unique_clusters_count}/{semantic.total_non_gold}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/80 p-2">
              <p className="text-[10px] text-zinc-500">Dedup Savings</p>
              <p className="font-mono text-sm font-semibold text-emerald-700">
                {semantic.dedup_savings_pct}%
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/80 p-2">
              <p className="text-[10px] text-zinc-500">Gold Leakage</p>
              <p
                className={`font-mono text-sm font-semibold ${
                  semantic.gold_leakage_count > 0
                    ? "text-rose-600"
                    : "text-zinc-950"
                }`}
              >
                {semantic.gold_leakage_count}
              </p>
            </div>
          </div>

          {semantic.gold_leakage.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-800">
              <p className="flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Gold benchmark leakage detected
              </p>
              <p className="mt-0.5 truncate">
                {semantic.gold_leakage[0].task_prompt} (sim:{" "}
                {semantic.gold_leakage[0].similarity})
              </p>
            </div>
          )}

          {semantic.duplicate_pairs.length > 0 && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-[11px] text-zinc-700">
              Near-duplicate pair (sim {semantic.duplicate_pairs[0].similarity}):{" "}
              <span className="italic">{semantic.duplicate_pairs[0].prompt_a}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
