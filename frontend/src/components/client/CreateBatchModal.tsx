"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Plus, Trash2, Upload, X } from "lucide-react";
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
  const [showAllItems, setShowAllItems] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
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

  async function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);

    try {
      const content = await file.text();
      if (file.name.toLowerCase().endsWith(".json")) {
        const parsed = JSON.parse(content) as {
          title?: string;
          data_type?: "text_classification" | "rlhf_ranking" | "image_classification";
          options?: string[];
          items?: Array<{
            prompt_text?: string;
            media_url?: string | null;
            is_gold?: boolean;
            expected_label?: string | null;
          }>;
        };
        if (!Array.isArray(parsed.items) || parsed.items.length < 2) {
          throw new Error("JSON must include an 'items' array with at least 2 tasks.");
        }
        if (parsed.title) setTitle(parsed.title);
        if (parsed.data_type) setDataType(parsed.data_type);
        const importedOptions =
          Array.isArray(parsed.options) && parsed.options.length >= 2
            ? parsed.options
            : parsedOptions;
        if (Array.isArray(parsed.options) && parsed.options.length >= 2) {
          setOptionsText(parsed.options.join(", "));
        }
        setItems(
          parsed.items.map((row) => ({
            prompt_text: String(row.prompt_text || ""),
            media_url: row.media_url ?? null,
            is_gold: Boolean(row.is_gold),
            expected_label: String(
              row.expected_label || importedOptions[0] || ""
            ),
          }))
        );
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
      setError(
        err instanceof Error ? err.message : "Could not parse uploaded file."
      );
    }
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
  const visibleItems = showAllItems ? items : items.slice(0, 8);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-3 backdrop-blur-sm sm:p-4">
      <div className="liquid-glass max-h-[90vh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-white/60 pb-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950">
              Create Labelling Batch
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600">
              Upload a JSON/CSV dataset or add tasks manually with 1+ hidden
              benchmarks.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <label className="liquid-glass-pill inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-white/80">
              <Upload className="h-3.5 w-3.5 text-indigo-600" />
              Import JSON / CSV
              <input
                type="file"
                accept=".json,.csv"
                onChange={handleFileImport}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={onClose}
              className="liquid-glass-pill rounded-xl p-1.5 text-zinc-600 hover:bg-white/80 hover:text-zinc-950"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
              Batch Title
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="rounded-xl border border-white/70 bg-white/55 px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:bg-white/80 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
              Task Type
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
                className="rounded-xl border border-white/70 bg-white/55 px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:bg-white/80 focus:outline-none"
              >
                <option value="text_classification">Text Tagging</option>
                <option value="rlhf_ranking">Safety Review</option>
                <option value="image_classification">Image Vision</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
            Label Options (comma-separated)
            <input
              type="text"
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              placeholder="Positive, Neutral, Negative"
              className="rounded-xl border border-white/70 bg-white/55 px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:bg-white/80 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/65 bg-white/40 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-medium text-zinc-800">
              <span>{items.length} Tasks</span>
              <span className="text-zinc-400">·</span>
              <span className="text-indigo-700">{goldTotal} Hidden Gold</span>
              <span className="text-zinc-400">·</span>
              <span className="font-mono text-zinc-900">
                {billableTotal} Billable (${(billableTotal * 0.5).toFixed(2)})
              </span>
            </div>
            <div className="flex items-center gap-2">
              {items.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllItems((prev) => !prev)}
                  className="liquid-glass-pill rounded-lg px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-white/80"
                >
                  {showAllItems ? "Show First 8" : `Show All ${items.length}`}
                </button>
              )}
              <button
                type="button"
                onClick={addItem}
                className="liquid-glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-white/80"
              >
                <Plus className="h-3 w-3" />
                Add Task
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {visibleItems.map((item, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2.5 rounded-xl border border-white/70 bg-white/45 p-3 backdrop-blur-sm"
              >
                <div className="flex items-start gap-2">
                  <textarea
                    rows={2}
                    value={item.prompt_text}
                    placeholder="Enter text or prompt to label..."
                    onChange={(e) =>
                      updateItem(idx, { prompt_text: e.target.value })
                    }
                    className="flex-1 rounded-lg border border-white/70 bg-white/65 px-3 py-1.5 text-sm text-zinc-950 focus:border-indigo-500 focus:bg-white/90 focus:outline-none"
                  />
                  {items.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="rounded-md p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    {dataType === "image_classification" && (
                      <label className="liquid-glass-pill inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-white/80">
                        <ImagePlus className="h-3.5 w-3.5 text-indigo-600" />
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
                    <label className="inline-flex items-center gap-2 font-medium text-zinc-700">
                      <input
                        type="checkbox"
                        checked={item.is_gold}
                        onChange={(e) =>
                          updateItem(idx, { is_gold: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-indigo-600"
                      />
                      Hidden Benchmark Item
                    </label>
                    {item.media_url && (
                      <span className="max-w-[240px] truncate font-mono text-[11px] text-emerald-700">
                        {item.media_url}
                      </span>
                    )}
                  </div>

                  {item.is_gold && (
                    <label className="flex items-center gap-2 text-zinc-600">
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
                        className="rounded-md border border-white/70 bg-white/70 px-2 py-1 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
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

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-white/60 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="liquid-glass-pill rounded-xl px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-white/80"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="taste-btn vl-btn-primary rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Launch Batch"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
