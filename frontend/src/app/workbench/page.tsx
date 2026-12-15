"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  fetchAnnotatorLeaderboard,
  fetchAuthMe,
  fetchBatchAnnotator,
  fetchBatches,
  fetchPayoutsSummary,
  formatUsd,
  settlePayout,
  submitBatchLabels,
  suggestBatchLabels,
  type BatchAnnotatorDetail,
  type BatchSubmitResult,
  type BatchSummary,
  type LeaderboardEntry,
  type PayoutSummary,
} from "@/lib/api";
import { StatusBadge } from "@/components/client/StatusBadge";

type ViewMode = "focus" | "list";

export default function AnnotatorWorkbenchPage() {
  const router = useRouter();
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BatchAnnotatorDetail | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>("focus");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<BatchSubmitResult | null>(
    null
  );
  const [payouts, setPayouts] = useState<PayoutSummary | null>(null);
  const [settling, setSettling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchStartedAt, setBatchStartedAt] = useState<number | null>(null);
  const [usedAiAssist, setUsedAiAssist] = useState(false);
  const [sortByUncertainty, setSortByUncertainty] = useState(false);
  const [tierFilter, setTierFilter] = useState<"all" | "human_review" | "fast_track">("all");
  const [aiProgress, setAiProgress] = useState<{ done: number; total: number } | null>(null);
  const [leaders, setLeaders] = useState<LeaderboardEntry[]>([]);
  const [aiMeta, setAiMeta] = useState<
    Record<
      string,
      { confidence: number; routing_tier: string; uncertainty_score: number; suggested_label: string }
    >
  >({});

  const fetchQueue = useCallback(async (preferId?: string) => {
    const list = await fetchBatches();
    const target =
      (preferId && list.find((b) => b.id === preferId)) ||
      list.find((b) => b.status === "pending") ||
      list[0] ||
      null;
    return { list, targetId: target ? target.id : null };
  }, []);

  useEffect(() => {
    let active = true;
    fetchAuthMe().then((me) => {
      if (!active) return;
      if (!me.authenticated) {
        router.replace("/login");
        return;
      }
      Promise.all([
        fetchQueue(),
        fetchPayoutsSummary().catch(() => null),
        fetchAnnotatorLeaderboard().catch(() => null),
      ])
        .then(([{ list, targetId }, payoutData, lbData]) => {
          if (!active) return;
          setBatches(list);
          setSelectedBatchId(targetId);
          setPayouts(payoutData);
          if (lbData?.leaders) setLeaders(lbData.leaders);
        })
        .catch((err) => {
          if (!active) return;
          setError(
            err instanceof Error ? err.message : "Could not load batches."
          );
        })
        .finally(() => {
          if (active) setLoadingList(false);
        });
    });
    return () => {
      active = false;
    };
  }, [fetchQueue, router]);

  useEffect(() => {
    if (!selectedBatchId) return;
    let active = true;
    fetchBatchAnnotator(selectedBatchId)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setBatchStartedAt(Date.now());
        setUsedAiAssist(false);
        setAiMeta({});
        const initial: Record<string, string> = {};
        for (const item of data.task_items) {
          if (item.submitted_label) {
            initial[item.id] = item.submitted_label;
          }
        }
        setSelections(initial);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not load batch items."
        );
      });
    return () => {
      active = false;
    };
  }, [selectedBatchId]);

  const activeDetail =
    selectedBatchId && detail?.id === selectedBatchId ? detail : null;
  const loadingDetail = Boolean(selectedBatchId && !activeDetail && !error);

  function selectBatch(batchId: string) {
    setSubmitResult(null);
    setAiNote(null);
    setError(null);
    setFocusedIndex(0);
    setSelectedBatchId(batchId);
  }

  const chooseOption = useCallback(
    (taskItemId: string, option: string, itemIdx?: number) => {
      if (!activeDetail || activeDetail.status !== "pending") return;
      setSelections((prev) => ({ ...prev, [taskItemId]: option }));
      if (
        typeof itemIdx === "number" &&
        itemIdx + 1 < activeDetail.task_items.length
      ) {
        setFocusedIndex(itemIdx + 1);
      }
    },
    [activeDetail]
  );

  useEffect(() => {
    if (!activeDetail || activeDetail.status !== "pending") return;
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (!activeDetail) return;
      if (e.key === "ArrowRight") {
        setFocusedIndex((prev) =>
          Math.min(prev + 1, activeDetail.task_items.length - 1)
        );
        return;
      }
      if (e.key === "ArrowLeft") {
        setFocusedIndex((prev) => Math.max(prev - 1, 0));
        return;
      }
      const keyNum = Number(e.key);
      if (keyNum >= 1 && keyNum <= 9) {
        const currentTask = activeDetail.task_items[focusedIndex];
        const option = currentTask?.options[keyNum - 1];
        if (currentTask && option) {
          e.preventDefault();
          chooseOption(currentTask.id, option, focusedIndex);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDetail, focusedIndex, chooseOption]);

  async function handleAiSuggest() {
    if (!activeDetail) return;
    setAiBusy(true);
    setError(null);
    setAiNote(null);
    const totalCount = activeDetail.task_items.length;
    setAiProgress({ done: 0, total: totalCount });
    try {
      const next: Record<string, string> = { ...selections };
      const meta: Record<
        string,
        {
          confidence: number;
          routing_tier: string;
          uncertainty_score: number;
          suggested_label: string;
        }
      > = {};
      let fastCount = 0;
      let reviewCount = 0;
      let offset = 0;
      const chunkSize = 100;
      let lastSource = "heuristic_fallback";
      let totalFewShot = 0;

      while (true) {
        const res = await suggestBatchLabels(activeDetail.id, offset, chunkSize);
        lastSource = res.source;
        totalFewShot = Math.max(totalFewShot, res.few_shot_used ?? 0);
        for (const s of res.suggestions) {
          next[s.task_item_id] = s.suggested_label;
          const conf = s.confidence ?? 85;
          const tier = s.routing_tier ?? (conf >= 90 ? "fast_track" : "human_review");
          const uncertainty = s.uncertainty_score ?? Math.max(0, 100 - conf);
          meta[s.task_item_id] = {
            confidence: conf,
            routing_tier: tier,
            uncertainty_score: uncertainty,
            suggested_label: s.suggested_label,
          };
          if (tier === "fast_track") fastCount += 1;
          else reviewCount += 1;
        }
        const doneSoFar = Math.min(totalCount, offset + res.suggestions.length);
        setAiProgress({ done: doneSoFar, total: res.total_items || totalCount });
        setSelections({ ...next });
        setAiMeta({ ...meta });
        if (!res.has_more || res.suggestions.length === 0) break;
        offset += chunkSize;
      }

      setUsedAiAssist(true);
      setSortByUncertainty(true);
      setTierFilter("all");
      setFocusedIndex(0);
      const fewShotSuffix =
        totalFewShot > 0 ? ` (${totalFewShot} few-shot examples applied)` : "";
      setAiNote(
        lastSource === "gemini"
          ? `Gemini AI routed ${fastCount} fast-track (≥90%) and ${reviewCount} for human review${fewShotSuffix}. Verify and submit.`
          : lastSource === "groq"
            ? `Groq AI fallback routed ${fastCount} fast-track (≥90%) and ${reviewCount} for human review${fewShotSuffix}. Verify and submit.`
            : `AI routed ${fastCount} fast-track (≥90%) and ${reviewCount} for human review${fewShotSuffix}. Verify and submit.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not run AI pre-label."
      );
    } finally {
      setAiBusy(false);
      setAiProgress(null);
    }
  }

  function acceptAllFastTrack() {
    if (Object.keys(aiMeta).length === 0) return;
    const next = { ...selections };
    let applied = 0;
    for (const [taskId, info] of Object.entries(aiMeta)) {
      if (info.routing_tier === "fast_track") {
        next[taskId] = info.suggested_label;
        applied += 1;
      }
    }
    setSelections(next);
    setTierFilter("human_review");
    setFocusedIndex(0);
    setAiNote(`Accepted ${applied} fast-track (≥90%) predictions. Now reviewing uncertain items.`);
  }

  async function handleSubmit() {
    if (!activeDetail) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = activeDetail.task_items.map((item) => ({
        task_item_id: item.id,
        submitted_label: selections[item.id] || "",
      }));
      const elapsedSeconds =
        batchStartedAt !== null
          ? Math.max(0, (Date.now() - batchStartedAt) / 1000)
          : undefined;
      const res = await submitBatchLabels(activeDetail.id, payload, {
        elapsed_seconds:
          elapsedSeconds !== undefined ? Number(elapsedSeconds.toFixed(2)) : undefined,
        ai_assisted: usedAiAssist,
      });
      setSubmitResult(res);
      const [{ list }, refreshed, payoutData] = await Promise.all([
        fetchQueue(activeDetail.id),
        fetchBatchAnnotator(activeDetail.id),
        fetchPayoutsSummary().catch(() => null),
      ]);
      setBatches(list);
      setDetail(refreshed);
      if (payoutData) setPayouts(payoutData);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit batch."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const rawTasks = activeDetail ? activeDetail.task_items : [];
  const hasAiMeta = Object.keys(aiMeta).length > 0;
  const filteredTasks = hasAiMeta && tierFilter !== "all"
    ? rawTasks.filter((item) => aiMeta[item.id]?.routing_tier === tierFilter)
    : rawTasks;
  const orderedTasks =
    sortByUncertainty && hasAiMeta
      ? [...filteredTasks].sort(
          (a, b) =>
            (aiMeta[b.id]?.uncertainty_score ?? 0) -
            (aiMeta[a.id]?.uncertainty_score ?? 0)
        )
      : filteredTasks;
  const totalTasks = orderedTasks.length;
  const totalBatchTasks = rawTasks.length;
  const completedBatchTasks = rawTasks.filter((item) =>
    Boolean(selections[item.id])
  ).length;
  const completedTasks = orderedTasks.filter((item) =>
    Boolean(selections[item.id])
  ).length;
  const allLabelled = totalBatchTasks > 0 && completedBatchTasks === totalBatchTasks;
  const isEditable = activeDetail?.status === "pending";
  const currentTask = orderedTasks[focusedIndex] ?? null;

  const reputationTier =
    payouts && payouts.avg_gold_accuracy_pct >= 95 && payouts.verified_labels_count >= 50
      ? "Principal QA"
      : payouts && payouts.avg_gold_accuracy_pct >= 88
        ? "Senior Reviewer"
        : "Verified";

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:gap-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Team Workbench
          </h1>
          <p className="mt-1 text-[13px] text-zinc-500">
            Pick a batch, choose the right label (or press 1–4), and submit for
            quality verification.
          </p>
        </div>

        <Link
          href="/client"
          className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-white/80"
        >
          Client Portal
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Unified Annotator Earnings & Reputation Strip */}
      {payouts && (
        <section className="liquid-glass overflow-hidden rounded-2xl">
          <div className="grid grid-cols-2 divide-y divide-zinc-950/8 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-5 py-4 transition-colors hover:bg-white/35">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-600">
                Earned ($0.30/label)
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-zinc-950 tabular-nums">
                {formatUsd(payouts.total_earned_cents)}
              </p>
            </div>
            <div className="px-5 py-4 transition-colors hover:bg-white/35">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-600">
                Verified Labels
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-zinc-950 tabular-nums">
                {payouts.verified_labels_count}
              </p>
            </div>
            <div className="px-5 py-4 transition-colors hover:bg-white/35">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-600">
                  Gold Accuracy
                </p>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  {reputationTier}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
                {payouts.avg_gold_accuracy_pct}%
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 px-5 py-4 transition-colors hover:bg-white/35">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-600">
                  Pending Payout
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold text-zinc-950 tabular-nums">
                  {formatUsd(payouts.pending_payout_cents)}
                </p>
              </div>
              {payouts.pending_payout_cents > 0 && (
                <button
                  type="button"
                  disabled={settling}
                  onClick={async () => {
                    const firstPending = payouts.payouts.find(
                      (p) => p.status === "pending_payout"
                    );
                    if (!firstPending) return;
                    setSettling(true);
                    try {
                      await settlePayout(firstPending.id);
                      const next = await fetchPayoutsSummary();
                      setPayouts(next);
                    } finally {
                      setSettling(false);
                    }
                  }}
                  className="taste-btn shrink-0 rounded-lg bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {settling ? "..." : "Payout"}
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
          {error}
        </div>
      )}

      {submitResult && (
        <section
          className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 ${submitResult.qa_passed
            ? "border-emerald-200 bg-emerald-50/70"
            : "border-rose-200 bg-rose-50/70"
            }`}
        >
          <div className="flex items-start gap-3">
            {submitResult.qa_passed ? (
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
            )}
            <div>
              <h2
                className={`text-sm font-semibold ${submitResult.qa_passed ? "text-emerald-950" : "text-rose-950"
                  }`}
              >
                {submitResult.qa_passed
                  ? `Quality Check Passed — ${submitResult.billable_count} labels billed (${formatUsd(submitResult.estimated_charge_cents)})`
                  : submitResult.speed_trap_flagged
                    ? "Anti-Bot Speed Guard Triggered — $0.00 Charged"
                    : "Quality Check Failed — $0.00 Charged to Client"}
              </h2>
              <p
                className={`mt-1 text-xs ${submitResult.qa_passed ? "text-emerald-800" : "text-rose-800"
                  }`}
              >
                {submitResult.speed_trap_flagged
                  ? submitResult.message
                  : `Benchmark accuracy: ${submitResult.gold_passed_count}/${submitResult.gold_items_count} (${Math.round(submitResult.gold_accuracy * 100)}%)${submitResult.qa_passed
                    ? " · Usage reported to Stripe Billing Meter."
                    : " · Below 80% minimum threshold, billing blocked."
                  }`}
              </p>
            </div>
          </div>

          <Link
            href="/client"
            className="rounded-lg bg-white px-3.5 py-2 text-xs font-medium text-zinc-900 ring-1 ring-zinc-200 hover:bg-zinc-50"
          >
            View on Client Portal →
          </Link>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        {/* Unified Batch Queue Sidebar */}
        <aside className="liquid-glass flex min-w-0 flex-col self-start overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-zinc-950/8 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
              Batch Queue
            </p>
            <span className="rounded-md bg-zinc-950/6 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700 tabular-nums">
              {batches.length}
            </span>
          </div>

          <div className="divide-y divide-zinc-950/8 lg:max-h-[600px] lg:overflow-y-auto overscroll-contain">
            {loadingList ? (
              <div className="flex flex-col gap-2 p-3">
                <div className="h-14 rounded-xl border border-white/50 bg-[#e8dcc0]/35" />
                <div className="h-14 rounded-xl border border-white/50 bg-[#e8dcc0]/35" />
                <div className="h-14 rounded-xl border border-white/50 bg-[#e8dcc0]/35" />
              </div>
            ) : batches.length === 0 ? (
              <p className="px-4 py-6 text-xs text-zinc-600">
                No batches yet. Create one in Client Portal.
              </p>
            ) : (
              batches.map((b) => {
                const selected = b.id === selectedBatchId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => selectBatch(b.id)}
                    className={`flex w-full flex-col items-start gap-2 border-l-2 px-4 py-3.5 text-left transition-colors duration-150 ${selected
                      ? "border-l-emerald-700 bg-white/75 text-zinc-950"
                      : "border-l-transparent text-zinc-700 hover:bg-white/45 hover:text-zinc-950"
                      }`}
                  >
                    <span className="line-clamp-2 text-[13px] font-medium">
                      {b.title}
                    </span>
                    <div className="flex w-full items-center justify-between gap-2">
                      <StatusBadge status={b.status} />
                      <span className="font-mono text-[11px] tabular-nums text-zinc-600">
                        {b.total_items} items
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {leaders.length > 0 && (
            <div className="border-t border-zinc-950/8 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
                  QA Leaderboard
                </h3>
                <span className="text-[10px] text-zinc-500">Top Accuracy</span>
              </div>
              <div className="mt-2.5 space-y-2">
                {leaders.slice(0, 5).map((l, idx) => (
                  <div
                    key={`${l.display_name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/60 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-zinc-900">
                        {idx + 1}. {l.display_name}
                      </p>
                      <p className="text-[10px] text-zinc-500">
                        {l.tier} · {l.verified_labels_count} labels
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-emerald-700">
                      {l.avg_gold_accuracy_pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <section className="liquid-glass flex min-w-0 flex-col gap-5 rounded-2xl p-4 sm:p-6">
          {!activeDetail || loadingDetail ? (
            <p className="py-16 text-center text-[13px] text-zinc-600">
              {loadingDetail
                ? "Loading batch..."
                : "Select a batch from the left to begin."}
            </p>
          ) : (
            <>
              {/* Header + Actions */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-950/8 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-base font-semibold text-zinc-950">
                      {activeDetail.title}
                    </h2>
                    <StatusBadge status={activeDetail.status} />
                  </div>
                  <p className="mt-1 text-xs text-zinc-600 tabular-nums">
                    {completedTasks} of {totalTasks} labelled
                    {totalTasks > 0
                      ? ` (${Math.round((completedTasks / totalTasks) * 100)}%)`
                      : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* View Toggle */}
                  <div className="flex rounded-lg border border-zinc-950/10 bg-white/55 p-0.5 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setViewMode("focus")}
                      className={`rounded-md px-2.5 py-1 transition-colors ${viewMode === "focus"
                        ? "bg-white text-zinc-950 shadow-2xs"
                        : "text-zinc-600 hover:text-zinc-950"
                        }`}
                    >
                      One-by-One
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      className={`rounded-md px-2.5 py-1 transition-colors ${viewMode === "list"
                        ? "bg-white text-zinc-950 shadow-2xs"
                        : "text-zinc-600 hover:text-zinc-950"
                        }`}
                    >
                      All Items
                    </button>
                  </div>

                  {Object.keys(aiMeta).length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSortByUncertainty((prev) => !prev);
                        setFocusedIndex(0);
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        sortByUncertainty
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-zinc-950/10 bg-white/60 text-zinc-700 hover:bg-white"
                      }`}
                    >
                      {sortByUncertainty ? "Hardest First (On)" : "Sort: Hardest First"}
                    </button>
                  )}

                  {isEditable && (
                    <>
                      <button
                        type="button"
                        disabled={aiBusy || submitting}
                        onClick={handleAiSuggest}
                        className="taste-btn inline-flex items-center gap-1.5 rounded-lg border border-zinc-950/12 bg-white/80 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Cpu className="h-3.5 w-3.5 text-zinc-600" />
                        {aiBusy ? "Filling..." : "Gemini AI Pre-Label"}
                      </button>

                      <button
                        type="button"
                        disabled={!allLabelled || submitting}
                        onClick={handleSubmit}
                        className={`group taste-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-medium ${
                          !allLabelled || submitting
                            ? "cursor-not-allowed border border-zinc-950/10 bg-zinc-950/6 text-zinc-500"
                            : "vl-btn-primary"
                        }`}
                      >
                        <Send className="h-3.5 w-3.5 transition-transform duration-200 group-enabled:group-hover:-translate-y-0.5 group-enabled:group-hover:translate-x-0.5" />
                        {submitting ? "Checking..." : "Submit Batch"}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Clean Progress Bar */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-950/8">
                <div
                  className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                  style={{
                    width: `${totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0
                      }%`,
                  }}
                />
              </div>

              {aiProgress && (
                <div className="rounded-xl border border-zinc-950/10 bg-white/80 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center justify-between text-zinc-700">
                    <span className="font-medium">
                      Running AI Pre-Label in chunks…
                    </span>
                    <span className="font-mono font-semibold text-zinc-950">
                      {aiProgress.done} / {aiProgress.total}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                    <div
                      className="h-full rounded-full bg-zinc-950 transition-all duration-200"
                      style={{
                        width: `${aiProgress.total > 0 ? (aiProgress.done / aiProgress.total) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {hasAiMeta && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-950/8 bg-white/60 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["all", "human_review", "fast_track"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => {
                          setTierFilter(f);
                          setFocusedIndex(0);
                        }}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          tierFilter === f
                            ? "bg-zinc-950 text-white"
                            : "bg-white text-zinc-700 hover:bg-zinc-100"
                        }`}
                      >
                        {f === "all"
                          ? `All (${rawTasks.length})`
                          : f === "human_review"
                            ? "Human Review (<90%)"
                            : "Fast-Track (≥90%)"}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={acceptAllFastTrack}
                    className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Accept Fast-Track &amp; Review Uncertain
                  </button>
                </div>
              )}

              {activeDetail.guidelines && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-950">
                  <span className="font-semibold">Labelling Guidelines: </span>
                  {activeDetail.guidelines}
                </div>
              )}

              {aiNote && (
                <div className="rounded-lg bg-zinc-50 px-3.5 py-2 text-xs text-zinc-600">
                  {aiNote}
                </div>
              )}

              {/* Focus Mode (Default — Easy on Mac & iPad) */}
              {viewMode === "focus" && currentTask ? (
                <div className="flex flex-col gap-5 py-1">
                  <div className="rounded-xl border border-zinc-950/10 bg-white/75 p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-950/8 pb-3 text-xs text-zinc-600">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium text-zinc-700">
                          Item {focusedIndex + 1} of {totalTasks}
                        </span>
                        {aiMeta[currentTask.id] && (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${aiMeta[currentTask.id].routing_tier === "fast_track"
                              ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                              : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                              }`}
                          >
                            {aiMeta[currentTask.id].confidence}% ·{" "}
                            {aiMeta[currentTask.id].routing_tier === "fast_track"
                              ? "Fast-Track"
                              : "Human Review"}
                          </span>
                        )}
                      </div>
                      {selections[currentTask.id] ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                          Selected: {selections[currentTask.id]}
                        </span>
                      ) : isEditable && currentTask.options.length <= 9 ? (
                        <span className="font-mono text-[11px] text-zinc-500">
                          Press 1–{currentTask.options.length}
                        </span>
                      ) : null}
                    </div>

                    {currentTask.media_url && (
                      <div className="mb-4 overflow-hidden rounded-xl border border-zinc-950/8 bg-white/80 p-3">
                        <Image
                          src={currentTask.media_url}
                          alt={currentTask.prompt_text}
                          width={420}
                          height={220}
                          unoptimized
                          className="mx-auto h-auto w-full max-w-[420px] rounded-lg"
                        />
                      </div>
                    )}

                    <p className="text-[16px] font-medium leading-relaxed text-zinc-950">
                      {currentTask.prompt_text}
                    </p>
                  </div>

                  <div
                    className={`grid gap-2.5 ${
                      currentTask.options.length === 3
                        ? "sm:grid-cols-3"
                        : "sm:grid-cols-2"
                    }`}
                  >
                    {currentTask.options.map((option, optIdx) => {
                      const active = selections[currentTask.id] === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          disabled={!isEditable}
                          onClick={() =>
                            chooseOption(currentTask.id, option, focusedIndex)
                          }
                          className={`taste-btn flex items-center justify-between rounded-xl border px-4 py-3.5 text-left text-[13px] font-medium transition-all ${active
                            ? "vl-btn-primary border-orange-800"
                            : isEditable
                              ? "border-zinc-950/12 bg-white/80 text-zinc-900 hover:border-zinc-950/25 hover:bg-white"
                              : "border-zinc-950/8 bg-white/50 text-zinc-500"
                            }`}
                        >
                          <span>{option}</span>
                          {isEditable && optIdx < 9 && (
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${active
                                ? "bg-white/20 text-white"
                                : "bg-zinc-950/6 text-zinc-600"
                                }`}
                            >
                              {optIdx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Stepper Navigation */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-950/8 pt-4">
                    <button
                      type="button"
                      disabled={focusedIndex === 0}
                      onClick={() =>
                        setFocusedIndex((prev) => Math.max(prev - 1, 0))
                      }
                      className="group taste-btn inline-flex items-center gap-1.5 rounded-lg border border-zinc-950/12 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-150 group-enabled:group-hover:-translate-x-0.5" />
                      Previous
                    </button>

                    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-1.5 px-2">
                      {(() => {
                        const windowSize = 15;
                        const start =
                          totalTasks <= windowSize
                            ? 0
                            : Math.max(
                                0,
                                Math.min(
                                  focusedIndex - Math.floor(windowSize / 2),
                                  totalTasks - windowSize
                                )
                              );
                        const end =
                          totalTasks <= windowSize
                            ? totalTasks
                            : Math.min(totalTasks, start + windowSize);
                        const slice = orderedTasks.slice(start, end);
                        return (
                          <>
                            {start > 0 && (
                              <span className="px-0.5 font-mono text-[10px] text-zinc-400">
                                …
                              </span>
                            )}
                            {slice.map((item, offset) => {
                              const idx = start + offset;
                              const done = Boolean(selections[item.id]);
                              const current = idx === focusedIndex;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => setFocusedIndex(idx)}
                                  aria-label={`Go to item ${idx + 1}`}
                                  className={`h-2 rounded-full transition-all ${
                                    current
                                      ? "w-5 bg-emerald-700"
                                      : done
                                        ? "w-2 bg-emerald-700/45"
                                        : "w-2 bg-zinc-950/15 hover:bg-zinc-950/30"
                                  }`}
                                />
                              );
                            })}
                            {end < totalTasks && (
                              <span className="px-0.5 font-mono text-[10px] text-zinc-400">
                                …
                              </span>
                            )}
                            {totalTasks > windowSize && (
                              <span className="ml-1.5 rounded-md bg-zinc-950/6 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700 tabular-nums">
                                {focusedIndex + 1} / {totalTasks}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </div>

                    {focusedIndex < totalTasks - 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setFocusedIndex((prev) =>
                            Math.min(prev + 1, totalTasks - 1)
                          )
                        }
                        className="group taste-btn inline-flex items-center gap-1.5 rounded-lg border border-zinc-950/12 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-white"
                      >
                        Next
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                      </button>
                    ) : isEditable ? (
                      <button
                        type="button"
                        disabled={!allLabelled || submitting}
                        onClick={handleSubmit}
                        className={`taste-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-medium ${
                          !allLabelled || submitting
                            ? "cursor-not-allowed border border-zinc-950/10 bg-zinc-950/6 text-zinc-500"
                            : "vl-btn-primary"
                        }`}
                      >
                        <Send className="h-3.5 w-3.5" />
                        {submitting ? "Checking..." : "Finish & Submit"}
                      </button>
                    ) : (
                      <span className="w-16" />
                    )}
                  </div>
                </div>
              ) : (
                /* Clean List View */
                <div className="max-h-[540px] divide-y divide-zinc-100 overflow-y-auto overscroll-contain pr-1">
                  {orderedTasks.map((item, idx) => {
                    const picked = selections[item.id];
                    return (
                      <div key={item.id} className="flex flex-col gap-3 py-4">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm leading-relaxed text-zinc-900">
                            <span className="mr-2 font-mono text-xs text-zinc-500">
                              {idx + 1}.
                            </span>
                            {item.prompt_text}
                          </p>
                          {picked && (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                          )}
                        </div>

                        {item.media_url && (
                          <div className="overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 p-2 self-start">
                            <Image
                              src={item.media_url}
                              alt={item.prompt_text}
                              width={320}
                              height={168}
                              unoptimized
                              className="h-auto w-full max-w-[300px] rounded"
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          {item.options.map((option) => {
                            const active = picked === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                disabled={!isEditable}
                                onClick={() => chooseOption(item.id, option)}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${active
                                  ? "border-teal-700 bg-teal-700 text-white"
                                  : isEditable
                                    ? "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                                    : "border-zinc-200 bg-zinc-50 text-zinc-500"
                                  }`}
                              >
                                {option}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
