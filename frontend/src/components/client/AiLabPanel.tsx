"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Gauge,
  GitCompare,
  Layers,
  Play,
  Scale,
  Sparkles,
  TrendingUp,
  Trophy,
} from "lucide-react";

import {
  BatchAiEvalResult,
  BatchAnalyticsResult,
  BatchCalibrationResult,
  BatchConsensusResult,
  BatchDawidSkeneResult,
  BatchDriftResult,
  BatchSemanticAuditResult,
  BatchSummary,
  fetchBatchAnalytics,
  fetchBatchDrift,
  fetchBatchSemanticAudit,
  runBatchAiEval,
  runBatchCalibration,
  runBatchConsensus,
  runBatchDawidSkene,
} from "@/lib/api";

interface AiLabPanelProps {
  batches: BatchSummary[];
}

function kappaLabel(k: number): string {
  if (k >= 0.81) return "Almost Perfect";
  if (k >= 0.61) return "Substantial";
  if (k >= 0.41) return "Moderate";
  if (k >= 0.21) return "Fair";
  return "Slight";
}

export function AiLabPanel({ batches }: AiLabPanelProps) {
  const [selectedBatchId, setSelectedBatchId] = useState<string>(
    batches[0]?.id ?? ""
  );
  const [tab, setTab] = useState<
    "consensus" | "eval" | "semantic" | "analytics" | "calibration" | "drift" | "dawid"
  >("eval");
  const [maxErrorRate, setMaxErrorRate] = useState<number>(0.05);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [consensus, setConsensus] = useState<BatchConsensusResult | null>(null);
  const [aiEval, setAiEval] = useState<BatchAiEvalResult | null>(null);
  const [semantic, setSemantic] = useState<BatchSemanticAuditResult | null>(
    null
  );
  const [analytics, setAnalytics] = useState<BatchAnalyticsResult | null>(null);
  const [calibration, setCalibration] = useState<BatchCalibrationResult | null>(null);
  const [drift, setDrift] = useState<BatchDriftResult | null>(null);
  const [dawid, setDawid] = useState<BatchDawidSkeneResult | null>(null);

  const activeBatchId = batches.some((b) => b.id === selectedBatchId)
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
      } else if (tab === "semantic") {
        const res = await fetchBatchSemanticAudit(activeBatchId);
        setSemantic(res);
      } else if (tab === "calibration") {
        const res = await runBatchCalibration(activeBatchId, maxErrorRate);
        setCalibration(res);
      } else if (tab === "drift") {
        const res = await fetchBatchDrift(activeBatchId);
        setDrift(res);
      } else if (tab === "dawid") {
        const res = await runBatchDawidSkene(activeBatchId);
        setDawid(res);
      } else {
        const res = await fetchBatchAnalytics(activeBatchId);
        setAnalytics(res);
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

  const hasResult =
    (tab === "eval" && Boolean(aiEval)) ||
    (tab === "consensus" && Boolean(consensus)) ||
    (tab === "semantic" && Boolean(semantic)) ||
    (tab === "analytics" && Boolean(analytics)) ||
    (tab === "calibration" && Boolean(calibration)) ||
    (tab === "drift" && Boolean(drift)) ||
    (tab === "dawid" && Boolean(dawid));

  return (
    <section className="glass-card rounded-2xl p-5">
      <div className="flex items-center justify-between border-b border-zinc-950/8 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-950 text-white shadow-2xs">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
              AI Engineering Lab
            </h2>
            <p className="text-[11px] text-zinc-500">
              Model Evals · Cohen&apos;s Kappa · Embeddings
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3.5 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <select
            value={activeBatchId}
            onChange={(e) => {
              setSelectedBatchId(e.target.value);
              setConsensus(null);
              setAiEval(null);
              setSemantic(null);
              setAnalytics(null);
              setCalibration(null);
              setDrift(null);
              setDawid(null);
              setError(null);
            }}
            className="w-full appearance-none truncate rounded-xl border border-zinc-950/12 bg-white/90 py-2 pr-8 pl-3 text-xs font-medium text-zinc-900 shadow-2xs transition-colors focus:border-zinc-900 focus:outline-none"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} ({b.total_items} items)
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
        </div>

        <button
          type="button"
          onClick={handleRun}
          disabled={busy || !activeBatchId}
          className="taste-btn vl-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-2xs disabled:opacity-50"
        >
          <Play className="h-3 w-3 fill-current" />
          {busy ? "Running..." : "Run"}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-1 rounded-xl border border-zinc-950/8 bg-zinc-100/75 p-1 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => {
            setTab("eval");
            setError(null);
          }}
          className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 transition-all ${
            tab === "eval"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Sparkles className="h-3 w-3 shrink-0" />
          <span className="truncate">Gold Eval</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("consensus");
            setError(null);
          }}
          className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 transition-all ${
            tab === "consensus"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <GitCompare className="h-3 w-3 shrink-0" />
          <span className="truncate">Kappa</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("semantic");
            setError(null);
          }}
          className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 transition-all ${
            tab === "semantic"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Layers className="h-3 w-3 shrink-0" />
          <span className="truncate">Dedup</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("analytics");
            setError(null);
          }}
          className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 transition-all ${
            tab === "analytics"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <BarChart3 className="h-3 w-3 shrink-0" />
          <span className="truncate">Matrix</span>
        </button>
      </div>

      <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-zinc-950/8 bg-zinc-100/75 p-1 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => {
            setTab("calibration");
            setError(null);
          }}
          className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 transition-all ${
            tab === "calibration"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Gauge className="h-3 w-3 shrink-0" />
          <span className="truncate">Calib / Risk</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("drift");
            setError(null);
          }}
          className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 transition-all ${
            tab === "drift"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <TrendingUp className="h-3 w-3 shrink-0" />
          <span className="truncate">Drift (PSI)</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("dawid");
            setError(null);
          }}
          className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 transition-all ${
            tab === "dawid"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Scale className="h-3 w-3 shrink-0" />
          <span className="truncate">EM Jury</span>
        </button>
      </div>

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!hasResult && !error && (
        <div className="mt-3.5 rounded-xl border border-dashed border-zinc-950/12 bg-white/55 px-3.5 py-3 text-xs text-zinc-600">
          {tab === "eval" &&
            "Benchmark Gemini vs Groq on hidden Gold items for Accuracy, Macro-F1, and Latency."}
          {tab === "consensus" &&
            "Cross-check human labels against Gemini + Groq jury and compute Cohen's Kappa (κ)."}
          {tab === "semantic" &&
            "Scan task embeddings for near-duplicate clusters and Gold benchmark leakage."}
          {tab === "analytics" &&
            "Inspect class label distribution and Gold benchmark Confusion Matrix."}
          {tab === "calibration" &&
            "Measure LLM ECE, Brier Score, reliability buckets & optimal risk-coverage threshold."}
          {tab === "drift" &&
            "Detect label distribution shift vs verified history using JS Divergence and PSI."}
          {tab === "dawid" &&
            "Run Dawid-Skene EM truth inference to learn latent rater reliability & item entropy."}
        </div>
      )}

      {tab === "calibration" && (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white/75 px-3 py-2 text-[11px]">
          <span className="font-medium text-zinc-700">Max Allowed Error Rate</span>
          <select
            value={String(maxErrorRate)}
            onChange={(e) => setMaxErrorRate(Number(e.target.value))}
            className="rounded-lg border border-zinc-300 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-zinc-900"
          >
            <option value="0.01">1%</option>
            <option value="0.05">5%</option>
            <option value="0.1">10%</option>
            <option value="0.15">15%</option>
          </select>
        </div>
      )}

      {tab === "eval" && aiEval && (
        <div className="mt-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between text-[11px] text-zinc-600">
            <span>{aiEval.gold_items_count} Gold benchmarks evaluated</span>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
              <Trophy className="h-3 w-3" />
              {aiEval.winner.toUpperCase()}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {(["gemini", "groq"] as const).map((key) => {
              const m = aiEval.models[key];
              if (!m) return null;
              const isWinner = aiEval.winner === key;
              return (
                <div
                  key={key}
                  className={`rounded-xl border p-3 transition-colors ${
                    isWinner
                      ? "border-emerald-300 bg-emerald-50/40"
                      : "border-zinc-200/90 bg-white/85"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold capitalize text-zinc-950">
                      {key}
                    </span>
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
                      {m.latency_ms}ms
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-lg font-bold text-zinc-950 tabular-nums">
                    {m.gold_accuracy_pct}%
                  </p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${Math.min(100, m.gold_accuracy_pct)}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    F1: <strong className="text-zinc-800">{m.macro_f1}</strong> ·{" "}
                    {m.source}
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
            <p className="rounded-xl bg-zinc-50 px-3 py-2.5 text-zinc-600">
              Batch has no submitted labels yet. Submit labels on Workbench first.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
                  <p className="text-[10px] font-medium text-zinc-500">
                    3-Way Agree
                  </p>
                  <p className="mt-0.5 font-mono text-base font-bold text-zinc-950">
                    {consensus.consensus_pct}%
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
                  <p className="text-[10px] font-medium text-zinc-500">
                    Human-Jury κ
                  </p>
                  <p className="mt-0.5 font-mono text-base font-bold text-zinc-950">
                    {consensus.human_vs_jury_kappa ?? 0}
                  </p>
                  <p className="text-[10px] text-emerald-700">
                    {kappaLabel(consensus.human_vs_jury_kappa ?? 0)}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
                  <p className="text-[10px] font-medium text-zinc-500">
                    Model-Model κ
                  </p>
                  <p className="mt-0.5 font-mono text-base font-bold text-zinc-950">
                    {consensus.gemini_vs_groq_kappa ?? 0}
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    {kappaLabel(consensus.gemini_vs_groq_kappa ?? 0)}
                  </p>
                </div>
              </div>
              {consensus.disputed_items.length > 0 ? (
                <div className="max-h-36 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                  {consensus.disputed_items.slice(0, 4).map((d) => (
                    <div
                      key={d.task_item_id}
                      className="rounded-xl border border-amber-200 bg-amber-50/75 px-3 py-2 text-[11px]"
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
                <p className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-emerald-700">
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
            <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
              <p className="text-[10px] font-medium text-zinc-500">Clusters</p>
              <p className="mt-0.5 font-mono text-base font-bold text-zinc-950">
                {semantic.unique_clusters_count}/{semantic.total_non_gold}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
              <p className="text-[10px] font-medium text-zinc-500">
                Dedup Savings
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-emerald-700">
                {semantic.dedup_savings_pct}%
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
              <p className="text-[10px] font-medium text-zinc-500">Gold Leak</p>
              <p
                className={`mt-0.5 font-mono text-base font-bold ${
                  semantic.gold_leakage_count > 0
                    ? "text-rose-600"
                    : "text-zinc-950"
                }`}
              >
                {semantic.gold_leakage_count}
              </p>
            </div>
          </div>

          {semantic.gold_leakage.length > 0 ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
              <p className="flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Gold benchmark leakage detected
              </p>
              <p className="mt-0.5 truncate">
                {semantic.gold_leakage[0].task_prompt} (sim:{" "}
                {semantic.gold_leakage[0].similarity})
              </p>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Zero Gold leakage detected across scanned tasks.
            </p>
          )}

          {semantic.duplicate_pairs.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-700">
              Near-duplicate pair (sim {semantic.duplicate_pairs[0].similarity}):{" "}
              <span className="italic">
                {semantic.duplicate_pairs[0].prompt_a}
              </span>
            </div>
          )}
        </div>
      )}

      {tab === "analytics" && analytics && (
        <div className="mt-3.5 space-y-3 text-xs">
          {analytics.total_labelled === 0 ? (
            <p className="rounded-xl bg-zinc-50 px-3 py-2.5 text-zinc-600">
              No submitted labels yet. Submit this batch on Workbench to view distribution &amp; confusion matrix.
            </p>
          ) : (
            <>
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-zinc-700">
                  Label Distribution ({analytics.total_labelled} items)
                </p>
                {analytics.distribution.map((d) => (
                  <div key={d.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-zinc-800">{d.label}</span>
                      <span className="font-mono text-zinc-600">
                        {d.count} ({d.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full bg-zinc-900"
                        style={{ width: `${Math.min(100, d.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {analytics.gold_evaluated_count > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-zinc-700">
                      Gold Confusion Matrix
                    </span>
                    <span className="font-mono text-emerald-700">
                      Acc: {analytics.gold_accuracy_pct}%
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-zinc-200/90 bg-white/85 p-2">
                    <table className="w-full text-center font-mono text-[10px]">
                      <thead>
                        <tr className="text-zinc-500">
                          <th className="p-1 text-left">Exp \ Pred</th>
                          {analytics.labels.map((lbl) => (
                            <th key={lbl} className="truncate p-1">
                              {lbl.slice(0, 6)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.labels.map((exp) => (
                          <tr key={exp} className="border-t border-zinc-100">
                            <td className="p-1 text-left font-semibold text-zinc-800">
                              {exp.slice(0, 6)}
                            </td>
                            {analytics.labels.map((pred) => {
                              const val =
                                analytics.confusion_matrix[exp]?.[pred] ?? 0;
                              const isDiag = exp === pred;
                              return (
                                <td
                                  key={pred}
                                  className={`p-1 font-semibold ${
                                    isDiag && val > 0
                                      ? "bg-emerald-50 text-emerald-700"
                                      : val > 0
                                        ? "bg-rose-50 text-rose-700"
                                        : "text-zinc-400"
                                  }`}
                                >
                                  {val}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "calibration" && calibration && (
        <div className="mt-3.5 space-y-2.5 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
              <p className="text-[10px] font-medium text-zinc-500">ECE</p>
              <p className="mt-0.5 font-mono text-base font-bold text-zinc-950">
                {calibration.calibration.ece.toFixed(3)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
              <p className="text-[10px] font-medium text-zinc-500">Brier</p>
              <p className="mt-0.5 font-mono text-base font-bold text-zinc-950">
                {calibration.calibration.brier_score.toFixed(3)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
              <p className="text-[10px] font-medium text-zinc-500">Safe τ</p>
              <p className="mt-0.5 font-mono text-base font-bold text-emerald-700">
                {calibration.selective_classification.recommended_threshold !== null
                  ? `${Math.round(calibration.selective_classification.recommended_threshold * 100)}%`
                  : "—"}
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-2.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-700">
                Status: {calibration.calibration.calibration_status.replaceAll("_", " ")}
              </span>
              <span className="font-mono text-zinc-600">
                Cov: {Math.round(calibration.selective_classification.recommended_coverage * 100)}%
              </span>
            </div>
            <div className="mt-2 space-y-1.5">
              {calibration.calibration.bins
                .filter((b) => b.count > 0)
                .map((b) => (
                  <div key={b.range} className="space-y-0.5">
                    <div className="flex justify-between font-mono text-[10px] text-zinc-600">
                      <span>{b.range} (n={b.count})</span>
                      <span>
                        conf {Math.round((b.avg_confidence ?? 0) * 100)}% vs acc{" "}
                        {Math.round((b.avg_accuracy ?? 0) * 100)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full bg-zinc-900"
                        style={{ width: `${Math.min(100, Math.round((b.avg_accuracy ?? 0) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {tab === "drift" && drift && (
        <div className="mt-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between rounded-xl border border-zinc-200/90 bg-white/85 p-3">
            <div>
              <p className="text-[10px] text-zinc-500">
                vs {drift.baseline_batches_count} verified batches ({drift.baseline_count} items)
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-zinc-950">
                PSI {drift.psi.toFixed(3)} · JS {drift.js_divergence.toFixed(3)}
              </p>
            </div>
            <span
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                drift.drift_status === "stable"
                  ? "bg-emerald-50 text-emerald-700"
                  : drift.drift_status === "moderate_drift"
                    ? "bg-amber-50 text-amber-700"
                    : drift.drift_status === "significant_drift"
                      ? "bg-rose-50 text-rose-700"
                      : "bg-zinc-100 text-zinc-600"
              }`}
            >
              {drift.drift_status.replaceAll("_", " ")}
            </span>
          </div>
          {drift.per_label.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-zinc-200/90 bg-white/85 p-2.5">
              {drift.per_label.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-[11px]">
                  <span className="truncate font-medium text-zinc-800">{row.label}</span>
                  <span className="font-mono text-[10px] text-zinc-600">
                    {row.baseline_pct}% → {row.current_pct}% (
                    <span className={row.delta_pct >= 0 ? "text-emerald-700" : "text-rose-700"}>
                      {row.delta_pct >= 0 ? "+" : ""}
                      {row.delta_pct}%
                    </span>
                    )
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "dawid" && dawid && (
        <div className="mt-3.5 space-y-2.5 text-xs">
          <div className="rounded-xl border border-zinc-200/90 bg-white/85 p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-600">
              <span className="font-semibold text-zinc-800">
                Latent Rater Reliability ({dawid.iterations} EM iters)
              </span>
              <span className="font-mono">{dawid.item_count} items</span>
            </div>
            <div className="mt-2 space-y-1.5">
              {Object.entries(dawid.rater_reliability).map(([rater, score]) => (
                <div key={rater} className="space-y-0.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-medium capitalize text-zinc-800">
                      {rater.replaceAll("_", " ")}
                    </span>
                    <span className="font-mono font-semibold text-zinc-950">
                      {Math.round(score * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                    <div
                      className="h-full rounded-full bg-zinc-900"
                      style={{ width: `${Math.min(100, Math.round(score * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
