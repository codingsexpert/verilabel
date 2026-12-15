"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  FileSpreadsheet,
  ImagePlus,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createBatch, uploadTaskImage } from "@/lib/api";

interface DraftItem {
  prompt_text: string;
  media_url?: string | null;
  is_gold: boolean;
  expected_label: string;
}

interface CreateBatchModalProps {
  organizationId: string;
  onClose: () => void;
  onCreated: () => void;
}

const DEFAULT_OPTIONS = ["Positive", "Neutral", "Negative"];

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function CreateBatchModal({
  organizationId,
  onClose,
  onCreated,
}: CreateBatchModalProps) {
  const [title, setTitle] = useState("Batch #105 · Multilingual Support Audit");
  const [dataType, setDataType] = useState<
    "text_classification" | "rlhf_ranking" | "image_classification"
  >("text_classification");
  const [optionsText, setOptionsText] = useState(DEFAULT_OPTIONS.join(", "));
  const [guidelines, setGuidelines] = useState("");
  const [items, setItems] = useState<DraftItem[]>([
    {
      prompt_text: "Delivery arrived 3 days early and packaging was intact!",
      is_gold: true,
      expected_label: "Positive",
    },
    {
      prompt_text: "Still waiting for my GST invoice copy on email.",
      is_gold: false,
      expected_label: "Neutral",
    },
    {
      prompt_text: "App froze twice right at checkout confirmation.",
      is_gold: false,
      expected_label: "Negative",
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const taskListRef = useRef<HTMLDivElement | null>(null);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importedFileName, setImportedFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const parsedOptions = optionsText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  function addItem() {
    setItems((prev) => [
      ...prev,
      {
        prompt_text: "",
        is_gold: false,
        expected_label: parsedOptions[0] ?? "",
      },
    ]);
    requestAnimationFrame(() => {
      if (taskListRef.current) {
        taskListRef.current.scrollTop = taskListRef.current.scrollHeight;
      }
    });
  }

  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateItem(idx: number, patch: Partial<DraftItem>) {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  }

  async function handleTaskImageUpload(idx: number, file?: File) {
    if (!file) return;
    setUploadingIdx(idx);
    setError(null);
    try {
      const res = await uploadTaskImage(file);
      updateItem(idx, { media_url: res.media_url });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setUploadingIdx(null);
    }
  }

  async function importDatasetFile(file: File) {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".json") && !lowerName.endsWith(".jsonl") && !lowerName.endsWith(".csv")) {
      setError("Only .json, .jsonl, or .csv dataset files are supported.");
      return;
    }
    setError(null);
    setImportedFileName(file.name);

    try {
      const content = await file.text();
      if (lowerName.endsWith(".json") || lowerName.endsWith(".jsonl")) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(content);
        } catch {
          // Support JSONL (one JSON object per line)
          const lines = content
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          parsed = lines.map((line) => JSON.parse(line));
        }

        const obj =
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
        const rawRows = Array.isArray(parsed)
          ? parsed
          : obj
            ? (obj.items ?? obj.tasks ?? obj.data ?? obj.rows ?? obj.records)
            : null;

        if (!Array.isArray(rawRows) || rawRows.length < 2) {
          throw new Error(
            "JSON must contain an array (or 'items' / 'tasks' / 'data') with at least 2 tasks."
          );
        }

        if (obj && typeof obj.title === "string" && obj.title.trim()) {
          setTitle(obj.title);
        } else {
          setTitle(
            `Batch · ${file.name.replace(/\.(jsonl?|csv)$/i, "").replace(/[_-]+/g, " ")}`
          );
        }
        if (
          obj &&
          (obj.data_type === "text_classification" ||
            obj.data_type === "rlhf_ranking" ||
            obj.data_type === "image_classification")
        ) {
          setDataType(obj.data_type);
        }
        const importedOptions =
          obj && Array.isArray(obj.options) && obj.options.length >= 2
            ? obj.options.map((o) => String(o))
            : parsedOptions;
        if (obj && Array.isArray(obj.options) && obj.options.length >= 2) {
          setOptionsText(importedOptions.join(", "));
        }

        const mappedItems: DraftItem[] = rawRows
          .map((entry): DraftItem | null => {
            if (typeof entry === "string") {
              const txt = entry.trim();
              if (!txt) return null;
              return {
                prompt_text: txt,
                media_url: null,
                is_gold: false,
                expected_label: importedOptions[0] ?? "",
              };
            }
            if (!entry || typeof entry !== "object") return null;
            const row = entry as Record<string, unknown>;
            const rawPrompt =
              row.prompt_text ??
              row.text ??
              row.prompt ??
              row.review ??
              row.comment ??
              row.content ??
              row.input ??
              row.sentence ??
              row.query ??
              "";
            const promptText = String(rawPrompt).trim();
            if (!promptText) return null;
            const isGoldRaw = row.is_gold ?? row.gold ?? false;
            const isGold =
              typeof isGoldRaw === "boolean"
                ? isGoldRaw
                : ["true", "1", "yes"].includes(String(isGoldRaw).toLowerCase());
            const expectedRaw =
              row.expected_label ?? row.label ?? row.expected ?? row.answer ?? "";
            const expectedLabel = String(
              expectedRaw || importedOptions[0] || ""
            ).trim();
            return {
              prompt_text: promptText,
              media_url:
                typeof row.media_url === "string" ? row.media_url : null,
              is_gold: isGold,
              expected_label: expectedLabel,
            };
          })
          .filter((item): item is DraftItem => item !== null);

        if (mappedItems.length < 2) {
          throw new Error("JSON must contain at least 2 valid task rows.");
        }
        setItems(mappedItems);
        return;
      }

      // CSV import: expects prompt_text (or text/prompt/review/comment), is_gold, expected_label
      const cleanContent = content.replace(/^\uFEFF/, "");
      const lines = cleanContent
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        throw new Error("CSV needs a header row and at least 2 data rows.");
      }
      const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
      const promptAliases = ["prompt_text", "text", "prompt", "review", "comment", "content"];
      const matchedPromptIdx = header.findIndex((h) => promptAliases.includes(h));
      const hasHeader =
        matchedPromptIdx >= 0 ||
        header.includes("is_gold") ||
        header.includes("expected_label");
      const dataLines = hasHeader ? lines.slice(1) : lines;
      const promptIdx = matchedPromptIdx >= 0 ? matchedPromptIdx : 0;
      const goldIdx = hasHeader ? header.indexOf("is_gold") : 1;
      const expIdx = hasHeader ? header.indexOf("expected_label") : 2;
      const mediaIdx = hasHeader ? header.indexOf("media_url") : -1;

      const imported: DraftItem[] = dataLines
        .map((line) => {
          const cols = parseCsvLine(line);
          const goldRaw = goldIdx >= 0 ? (cols[goldIdx] || "").toLowerCase() : "";
          const isGold = goldRaw === "true" || goldRaw === "1" || goldRaw === "yes";
          return {
            prompt_text: cols[promptIdx] || "",
            media_url: mediaIdx >= 0 ? cols[mediaIdx] || null : null,
            is_gold: isGold,
            expected_label:
              (expIdx >= 0 ? cols[expIdx] : "") || parsedOptions[0] || "",
          };
        })
        .filter((row) => row.prompt_text.trim().length > 0);

      if (imported.length < 2) {
        throw new Error("CSV must have at least 2 valid task rows.");
      }
      setTitle(
        `Batch · ${file.name.replace(/\.(csv|json)$/i, "").replace(/[_-]+/g, " ")}`
      );
      setItems(imported);
    } catch (err) {
      setImportedFileName(null);
      setError(
        err instanceof Error ? err.message : "Could not parse uploaded file."
      );
    }
  }

  function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void importDatasetFile(file);
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target) setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void importDatasetFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (parsedOptions.length < 2) {
      setError("Provide at least 2 comma-separated label options.");
      return;
    }

    const cleanedItems = items.map((item) => ({
      prompt_text: item.prompt_text.trim(),
      media_url: item.media_url ?? null,
      options: parsedOptions,
      is_gold: item.is_gold,
      expected_label: item.is_gold
        ? parsedOptions.includes(item.expected_label)
          ? item.expected_label
          : parsedOptions[0]
        : null,
    }));

    if (title.trim().length < 3) {
      setError("Batch title must be at least 3 characters.");
      return;
    }

    if (cleanedItems.length < 2) {
      setError("Include at least 2 task items in the batch.");
      return;
    }

    if (cleanedItems.some((item) => item.prompt_text.length < 3)) {
      setError("Every task item needs at least 3 characters of prompt text.");
      return;
    }

    const goldCount = cleanedItems.filter((item) => item.is_gold).length;
    if (goldCount < 1) {
      setError("Mark at least 1 item as a hidden Gold benchmark.");
      return;
    }
    if (cleanedItems.length - goldCount < 1) {
      setError("Include at least 1 non-Gold billable item.");
      return;
    }

    setSubmitting(true);
    try {
      await createBatch({
        organization_id: organizationId,
        title: title.trim(),
        data_type: dataType,
        guidelines: guidelines.trim() || null,
        items: cleanedItems,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create batch.");
    } finally {
      setSubmitting(false);
    }
  }

  const goldTotal = items.filter((i) => i.is_gold).length;
  const billableTotal = Math.max(0, items.length - goldTotal);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-3 backdrop-blur-sm sm:p-4">
      <div
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-[#fdfaf2]/98 shadow-[0_24px_60px_-15px_rgba(24,20,10,0.32)] backdrop-blur-xl transition-colors ${
          isDragging ? "border-emerald-700 ring-2 ring-emerald-700/30" : "border-zinc-950/12"
        }`}
      >
        {isDragging && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#fdfaf2]/92 backdrop-blur-xs">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
              <Upload className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-zinc-950">
              Drop JSON or CSV dataset here
            </p>
            <p className="text-xs text-zinc-600">
              Tasks and hidden benchmarks will load automatically
            </p>
          </div>
        )}
        {/* Pinned Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-950/8 bg-white/50 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-zinc-950 sm:text-lg">
              Create Labelling Batch
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600">
              Import a dataset or add tasks below with at least 1 hidden Gold
              benchmark.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-950/10 bg-white p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          {/* Scrollable Body */}
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5 sm:p-6">
            <label className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-zinc-950/20 bg-white/80 px-4 py-3 text-xs transition-all hover:border-emerald-700/60 hover:bg-white">
              <div className="flex items-center gap-3 text-zinc-700">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-100">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div className="flex flex-col">
                  {importedFileName ? (
                    <>
                      <span className="font-semibold text-zinc-950">
                        {importedFileName}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        Loaded {items.length} tasks · drop another file to replace
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-medium text-zinc-900">
                        Drop <code className="font-mono">.json</code>,{" "}
                        <code className="font-mono">.jsonl</code>, or{" "}
                        <code className="font-mono">.csv</code> dataset here
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        Or click to browse from your computer
                      </span>
                    </>
                  )}
                </div>
              </div>
              <span className="shrink-0 rounded-lg border border-zinc-950/12 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 shadow-2xs group-hover:border-zinc-950/25">
                Browse
              </span>
              <input
                type="file"
                accept=".json,.jsonl,.csv"
                onChange={handleFileImport}
                className="hidden"
              />
            </label>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
                Batch Title
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="rounded-lg border border-zinc-950/12 bg-white px-3 py-2 text-sm text-zinc-950 shadow-2xs transition-colors focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
                Task Type
                <div className="relative">
                  <select
                    value={dataType}
                    onChange={(e) =>
                      setDataType(
                        e.target.value as
                          | "text_classification"
                          | "rlhf_ranking"
                          | "image_classification"
                      )
                    }
                    className="w-full appearance-none rounded-lg border border-zinc-950/12 bg-white py-2 pr-9 pl-3 text-sm text-zinc-950 shadow-2xs transition-colors focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="text_classification">Text Tagging</option>
                    <option value="rlhf_ranking">Safety Review</option>
                    <option value="image_classification">Image Vision</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                </div>
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
                Label Options (comma-separated)
                <input
                  type="text"
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="Positive, Neutral, Negative"
                  className="rounded-lg border border-zinc-950/12 bg-white px-3 py-2 text-sm text-zinc-950 shadow-2xs transition-colors focus:border-emerald-700 focus:outline-none"
                />
              </label>
              {parsedOptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {parsedOptions.map((opt) => (
                    <span
                      key={opt}
                      className="rounded-md border border-zinc-950/10 bg-white/80 px-2 py-0.5 text-[11px] font-medium text-zinc-700"
                    >
                      {opt}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
              Labelling Guidelines / Rubric (optional)
              <textarea
                rows={2}
                value={guidelines}
                onChange={(e) => setGuidelines(e.target.value)}
                placeholder="e.g. Mark sarcastic praise as Negative. Escalate billing disputes as Billing."
                className="resize-none rounded-lg border border-zinc-950/12 bg-white px-3 py-2 text-xs leading-relaxed text-zinc-950 shadow-2xs transition-colors focus:border-emerald-700 focus:outline-none"
              />
            </label>

            {/* Unified Task List Card */}
            <div className="overflow-hidden rounded-xl border border-zinc-950/12 bg-white shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-950/8 bg-[#faf6eb]/90 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-medium text-zinc-800">
                  <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-zinc-900 shadow-2xs">
                    {items.length} Tasks
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      goldTotal > 0
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    {goldTotal} Gold
                  </span>
                  <span className="font-mono text-[11px] text-zinc-600">
                    {billableTotal} Billable (${(billableTotal * 0.5).toFixed(2)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addItem}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-950/12 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-900 shadow-2xs transition-colors hover:bg-zinc-50"
                >
                  <Plus className="h-3 w-3" />
                  Add Task
                </button>
              </div>

              <div
                ref={taskListRef}
                className="max-h-[300px] divide-y divide-zinc-950/8 overflow-y-auto overscroll-contain"
              >
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col gap-2.5 p-3.5 transition-colors ${
                      item.is_gold ? "bg-emerald-50/30" : "hover:bg-[#fdfaf2]/70"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-100 font-mono text-[11px] font-semibold text-zinc-600">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <textarea
                        rows={1}
                        ref={(el) => {
                          if (el) {
                            el.style.height = "auto";
                            el.style.height = `${el.scrollHeight}px`;
                          }
                        }}
                        value={item.prompt_text}
                        placeholder="Enter text or prompt to label..."
                        onChange={(e) => {
                          e.currentTarget.style.height = "auto";
                          e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                          updateItem(idx, { prompt_text: e.target.value });
                        }}
                        className="flex-1 resize-none overflow-hidden rounded-lg border border-zinc-950/10 bg-[#fdfaf2]/60 px-3 py-2 text-sm leading-relaxed text-zinc-950 [field-sizing:content] focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                      {items.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="mt-1 rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 pl-8 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {dataType === "image_classification" && (
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-950/12 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50">
                            <ImagePlus className="h-3.5 w-3.5 text-emerald-700" />
                            {uploadingIdx === idx
                              ? "Uploading..."
                              : item.media_url
                                ? "Image Uploaded ✓"
                                : "Upload Image"}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              className="sr-only"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                handleTaskImageUpload(idx, f);
                              }}
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(idx, { is_gold: !item.is_gold })
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            item.is_gold
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : "border-zinc-950/12 bg-white text-zinc-600 hover:border-zinc-950/25 hover:text-zinc-900"
                          }`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {item.is_gold ? "Gold Benchmark" : "Mark as Gold"}
                        </button>
                        {item.media_url && (
                          <span className="max-w-[220px] truncate font-mono text-[11px] text-emerald-700">
                            {item.media_url}
                          </span>
                        )}
                      </div>

                      {item.is_gold && (
                        <label className="flex items-center gap-2 text-[11px] font-medium text-zinc-600">
                          Expected:
                          <select
                            value={
                              parsedOptions.includes(item.expected_label)
                                ? item.expected_label
                                : parsedOptions[0] ?? ""
                            }
                            onChange={(e) =>
                              updateItem(idx, { expected_label: e.target.value })
                            }
                            className="rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs font-medium text-zinc-900 focus:border-emerald-700 focus:outline-none"
                          >
                            {parsedOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
          </div>

          {/* Pinned Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-950/8 bg-[#faf6eb]/90 px-5 py-3.5 sm:px-6">
            <span className="text-[11px] text-zinc-600">
              Max charge on QA pass:{" "}
              <strong className="font-mono font-semibold text-zinc-950">
                ${(billableTotal * 0.5).toFixed(2)}
              </strong>{" "}
              ({billableTotal} billable)
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-950/12 bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="taste-btn vl-btn-primary rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                {submitting ? "Creating..." : "Launch Batch"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
