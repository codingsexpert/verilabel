"use client";

import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { createBatch } from "@/lib/api";

interface DraftItem {
  prompt_text: string;
  is_gold: boolean;
  expected_label: string;
}

interface CreateBatchModalProps {
  organizationId: string;
  onClose: () => void;
  onCreated: () => void;
}

const DEFAULT_OPTIONS = ["Positive", "Neutral", "Negative"];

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
  const [error, setError] = useState<string | null>(null);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (parsedOptions.length < 2) {
      setError("Provide at least 2 comma-separated label options.");
      return;
    }

    const cleanedItems = items.map((item) => ({
      prompt_text: item.prompt_text.trim(),
      options: parsedOptions,
      is_gold: item.is_gold,
      expected_label: item.is_gold
        ? parsedOptions.includes(item.expected_label)
          ? item.expected_label
          : parsedOptions[0]
        : null,
    }));

    if (cleanedItems.some((item) => item.prompt_text.length < 3)) {
      setError("Every task item needs at least 3 characters of prompt text.");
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-950">
              Create Labelling Batch
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Include at least 1 hidden Gold benchmark item to enforce the QA Gate.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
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
                className="rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none"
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
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="text_classification">Text Classification</option>
                <option value="rlhf_ranking">RLHF Safety & Ranking</option>
                <option value="image_classification">Image Object Classification</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
            Label Options (comma-separated)
            <input
              type="text"
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none"
            />
          </label>

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-700">
                Task Items ({items.length})
              </span>
              <button
                type="button"
                onClick={addItem}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Task
              </button>
            </div>

            {items.map((item, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3"
              >
                <div className="flex items-start gap-2">
                  <textarea
                    rows={2}
                    value={item.prompt_text}
                    placeholder="Enter text or prompt to label..."
                    onChange={(e) =>
                      updateItem(idx, { prompt_text: e.target.value })
                    }
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none"
                  />
                  {items.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-200/70 hover:text-rose-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <label className="inline-flex items-center gap-2 font-medium text-zinc-700">
                    <input
                      type="checkbox"
                      checked={item.is_gold}
                      onChange={(e) =>
                        updateItem(idx, { is_gold: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                    Hidden Gold Benchmark Item
                  </label>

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
                        className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900"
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
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Launch Batch"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
