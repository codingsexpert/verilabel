"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Lock,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  fetchBatchAnnotator,
  fetchBatches,
  fetchOrgs,
  formatUsd,
  seedDemo,
  submitBatchLabels,
  suggestBatchLabels,
  type BatchAnnotatorDetail,
  type BatchSubmitResult,
  type BatchSummary,
} from "@/lib/api";
import { StatusBadge } from "@/components/client/StatusBadge";

export default function AnnotatorWorkbenchPage() {
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BatchAnnotatorDetail | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<BatchSubmitResult | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const fetchQueue = useCallback(async (preferId?: string) => {
    let orgs = await fetchOrgs();
    if (orgs.length === 0) {
      await seedDemo(false);
      orgs = await fetchOrgs();
    }
    const primaryOrg = orgs[0];
    const list = primaryOrg ? await fetchBatches(primaryOrg.id) : [];
    const target =
      (preferId && list.find((b) => b.id === preferId)) ||
      list.find((b) => b.status === "pending") ||
      list[0] ||
      null;
    return { list, targetId: target ? target.id : null };
  }, []);

  useEffect(() => {
    let active = true;
    fetchQueue()
      .then(({ list, targetId }) => {
        if (!active) return;
        setBatches(list);
        setSelectedBatchId(targetId);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load workbench batches."
        );
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [fetchQueue]);

  useEffect(() => {
    if (!selectedBatchId) return;
    let active = true;
    fetchBatchAnnotator(selectedBatchId)
      .then((data) => {
        if (!active) return;
        setDetail(data);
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
          err instanceof Error ? err.message : "Failed to load batch tasks."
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
      const keyNum = Number(e.key);
      if (keyNum >= 1 && keyNum <= 9 && activeDetail) {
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
    try {
      const res = await suggestBatchLabels(activeDetail.id);
      const next: Record<string, string> = { ...selections };
      for (const s of res.suggestions) {
        next[s.task_item_id] = s.suggested_label;
      }
      setSelections(next);
      setAiNote(
        res.source === "gemini"
          ? `Pre-filled ${res.suggestions.length} suggestions via ${res.model}. Review before submitting.`
          : `Pre-filled ${res.suggestions.length} suggestions via local matcher. Review before submitting.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to run AI pre-label."
      );
    } finally {
      setAiBusy(false);
    }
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
      const res = await submitBatchLabels(activeDetail.id, payload);
      setSubmitResult(res);
      const [{ list }, refreshed] = await Promise.all([
        fetchQueue(activeDetail.id),
        fetchBatchAnnotator(activeDetail.id),
      ]);
      setBatches(list);
      setDetail(refreshed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit batch labels."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const totalTasks = activeDetail?.task_items.length ?? 0;
  const completedTasks = activeDetail
    ? activeDetail.task_items.filter((item) => Boolean(selections[item.id])).length
    : 0;
  const allLabelled = totalTasks > 0 && completedTasks === totalTasks;
  const isEditable = activeDetail?.status === "pending";

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 bg-white px-6 py-8">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950">
              Annotator Workbench
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
              <Lock className="h-3 w-3 text-zinc-500" />
              Gold Items Hidden
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Indian Labelling Team Queue · Every submission passes through the
            automated Gold-Set Quality Gate before any Stripe Meter Event fires.
          </p>
        </div>

        <Link
          href="/client"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
        >
          View Billing on Client Portal
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {submitResult && (
        <section
          className={`rounded-2xl border p-5 ${
            submitResult.qa_passed
              ? "border-emerald-200 bg-emerald-50/70"
              : "border-rose-200 bg-rose-50/70"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {submitResult.qa_passed ? (
                <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-700" />
              ) : (
                <ShieldAlert className="mt-0.5 h-5 w-5 text-rose-700" />
              )}
              <div>
                <h2
                  className={`text-sm font-semibold ${
                    submitResult.qa_passed
                      ? "text-emerald-950"
                      : "text-rose-950"
                  }`}
                >
                  {submitResult.qa_passed
                    ? "QA Gate Passed — Verified Labels Billed via Stripe Meter"
                    : "QA Gate Failed — Billing Hard-Blocked ($0.00 Charged)"}
                </h2>
                <p
                  className={`mt-1 text-xs ${
                    submitResult.qa_passed
                      ? "text-emerald-800"
                      : "text-rose-800"
                  }`}
                >
                  {submitResult.message}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                  <span className="font-mono text-zinc-800">
                    Gold Score:{" "}
                    <strong>
                      {submitResult.gold_passed_count}/
                      {submitResult.gold_items_count} (
                      {Math.round(submitResult.gold_accuracy * 100)}%)
                    </strong>
                  </span>
                  <span className="font-mono text-zinc-800">
                    Billable Labels: <strong>{submitResult.billable_count}</strong>
                  </span>
                  <span className="font-mono text-zinc-800">
                    Charge:{" "}
                    <strong>
                      {formatUsd(submitResult.estimated_charge_cents)}
                    </strong>
                  </span>
                  {submitResult.meter_event_identifier && (
                    <span className="font-mono text-[11px] text-emerald-800">
                      Meter ID: {submitResult.meter_event_identifier}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <Link
              href="/client"
              className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 shadow-2xs ring-1 ring-zinc-200 hover:bg-zinc-50"
            >
              Inspect in Client Portal →
            </Link>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        {/* Batch Queue Sidebar */}
        <aside className="flex flex-col gap-2.5 rounded-2xl border border-zinc-200 bg-white p-4 self-start">
          <div className="flex items-center justify-between px-1 pb-1">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Batch Queue
            </h2>
            <span className="font-mono text-xs text-zinc-400">
              {batches.length}
            </span>
          </div>

          {loadingList ? (
            <p className="px-2 py-4 text-xs text-zinc-500">Loading queue...</p>
          ) : batches.length === 0 ? (
            <p className="px-2 py-4 text-xs text-zinc-500">
              No batches yet. Create one in the Client Portal.
            </p>
          ) : (
            batches.map((b) => {
              const selected = b.id === selectedBatchId;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => selectBatch(b.id)}
                  className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? "border-teal-600 bg-teal-50/40"
                      : "border-zinc-200 bg-white hover:bg-zinc-50"
                  }`}
                >
                  <span className="text-xs font-medium text-zinc-950">
                    {b.title}
                  </span>
                  <div className="flex w-full items-center justify-between gap-2">
                    <StatusBadge status={b.status} />
                    <span className="font-mono text-[11px] text-zinc-500">
                      {b.total_items} items
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Active Batch Labelling Workspace */}
        <section className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-6">
          {!activeDetail || loadingDetail ? (
            <p className="py-10 text-center text-xs text-zinc-500">
              {loadingDetail
                ? "Loading batch tasks..."
                : "Select a batch from the queue to start labelling."}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-base font-semibold text-zinc-950">
                      {activeDetail.title}
                    </h2>
                    <StatusBadge status={activeDetail.status} />
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Task type:{" "}
                    <span className="font-mono text-zinc-700">
                      {activeDetail.data_type}
                    </span>{" "}
                    · Progress:{" "}
                    <span className="font-mono font-medium text-zinc-900">
                      {completedTasks}/{totalTasks} labelled
                    </span>
                  </p>
                </div>

                {isEditable && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={aiBusy || submitting}
                      onClick={handleAiSuggest}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-45"
                    >
                      <Cpu className="h-3.5 w-3.5 text-zinc-600" />
                      {aiBusy ? "Pre-Labelling..." : "AI Pre-Label"}
                    </button>

                    <button
                      type="button"
                      disabled={!allLabelled || submitting}
                      onClick={handleSubmit}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {submitting ? "Running QA Gate..." : "Submit Batch"}
                    </button>
                  </div>
                )}
              </div>

              {aiNote && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
                  {aiNote}
                </div>
              )}

              {/* Progress Bar */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className="h-full rounded-full bg-teal-600 transition-all"
                  style={{
                    width: `${
                      totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0
                    }%`,
                  }}
                />
              </div>

              {/* Task Items List */}
              <div className="flex flex-col gap-3">
                {activeDetail.task_items.map((item, idx) => {
                  const picked = selections[item.id];
                  const isFocused = isEditable && idx === focusedIndex;
                  return (
                    <div
                      key={item.id}
                      onClick={() => isEditable && setFocusedIndex(idx)}
                      className={`flex flex-col gap-3 rounded-xl border bg-white p-4 transition-colors ${
                        isFocused
                          ? "border-teal-600 ring-1 ring-teal-600/20"
                          : "border-zinc-200"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5 rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-zinc-600">
                            #{idx + 1}
                          </span>
                          <p className="text-sm leading-relaxed text-zinc-950">
                            {item.prompt_text}
                          </p>
                        </div>
                        {picked && (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                        )}
                      </div>

                      {item.media_url && (
                        <div className="pl-7">
                          <div className="inline-block overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 p-2">
                            <Image
                              src={item.media_url}
                              alt={item.prompt_text}
                              width={420}
                              height={220}
                              unoptimized
                              className="h-auto w-full max-w-[380px] rounded-lg"
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2 pl-7">
                        {item.options.map((option, optIdx) => {
                          const active = picked === option;
                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={!isEditable}
                              onClick={(e) => {
                                e.stopPropagation();
                                chooseOption(item.id, option, idx);
                              }}
                              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                                active
                                  ? "border-teal-700 bg-teal-700 text-white"
                                  : isEditable
                                    ? "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
                                    : "border-zinc-200 bg-zinc-50 text-zinc-500"
                              }`}
                            >
                              {isEditable && optIdx < 9 && (
                                <span
                                  className={`rounded px-1 font-mono text-[10px] ${
                                    active
                                      ? "bg-teal-600 text-teal-50"
                                      : "bg-zinc-100 text-zinc-500"
                                  }`}
                                >
                                  {optIdx + 1}
                                </span>
                              )}
                              {option}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
