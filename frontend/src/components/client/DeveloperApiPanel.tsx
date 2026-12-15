"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Plus, Trash2, Webhook } from "lucide-react";
import {
  createApiKey,
  fetchApiKeys,
  revokeApiKey,
  testOrgWebhook,
  updateOrgWebhook,
  type ApiKeySummary,
} from "@/lib/api";

interface DeveloperApiPanelProps {
  organizationId: string;
}

export function DeveloperApiPanel({ organizationId }: DeveloperApiPanelProps) {
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [keyName, setKeyName] = useState("Training Pipeline");
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSaved, setWebhookSaved] = useState<string | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookTestResult, setWebhookTestResult] = useState<{
    delivered: boolean;
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    try {
      const list = await fetchApiKeys(organizationId);
      setKeys(list);
    } catch {
      // Ignore if unauthenticated in strict mode
    }
  }, [organizationId]);

  useEffect(() => {
    let active = true;
    fetchApiKeys(organizationId)
      .then((list) => {
        if (active) setKeys(list);
      })
      .catch(() => {
        // Ignore if unauthenticated in strict mode
      });
    return () => {
      active = false;
    };
  }, [organizationId]);

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!keyName.trim()) return;
    setBusy(true);
    setError(null);
    setNewRawKey(null);
    try {
      const res = await createApiKey(organizationId, keyName.trim());
      setNewRawKey(res.api_key);
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create API key.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(id: string) {
    setError(null);
    try {
      await revokeApiKey(id);
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke key.");
    }
  }

  async function handleSaveWebhook(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setWebhookSaved(null);
    setWebhookTestResult(null);
    try {
      const res = await updateOrgWebhook(
        organizationId,
        webhookUrl.trim() || null
      );
      setWebhookSaved(
        res.webhook_url ? `Webhook saved: ${res.webhook_url}` : "Webhook cleared."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid webhook URL.");
    }
  }

  async function handleTestWebhook() {
    setError(null);
    setWebhookTestResult(null);
    setTestingWebhook(true);
    try {
      const res = await testOrgWebhook(organizationId);
      setWebhookTestResult({ delivered: res.delivered, message: res.message });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not test webhook.");
    } finally {
      setTestingWebhook(false);
    }
  }

  return (
    <section className="liquid-glass rounded-2xl p-5">
      <div className="flex items-center justify-between border-b border-white/60 pb-3.5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-zinc-500" />
          <h2 className="text-sm font-semibold text-zinc-950">
            Developer API &amp; Webhooks
          </h2>
        </div>
        <span className="font-mono text-[11px] text-zinc-600">
          X-API-Key
        </span>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      {newRawKey && (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
          <p className="font-medium text-emerald-950">
            Copy your API key now — it won&apos;t be shown again:
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2.5 py-1.5 font-mono text-[11px] text-zinc-900 ring-1 ring-emerald-200">
              {newRawKey}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(newRawKey);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="taste-btn inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-2.5 py-1.5 font-medium text-white"
            >
              <Copy className="h-3 w-3" />
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleCreateKey} className="mt-4 flex gap-2">
        <input
          type="text"
          value={keyName}
          onChange={(e) => setKeyName(e.target.value)}
          placeholder="Key name (e.g. Prod ML Pipeline)"
          className="min-w-0 flex-1 rounded-lg border border-white/70 bg-white/55 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-950 focus:bg-white/80 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="group taste-btn inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5 transition-transform duration-200 group-hover:rotate-90" />
          Generate Key
        </button>
      </form>

      {keys.length > 0 && (
        <div className="mt-3 max-h-[220px] divide-y divide-zinc-100 overflow-y-auto overscroll-contain rounded-xl border border-zinc-200/80">
          {keys.map((k) => (
            <div
              key={k.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-zinc-900">{k.name}</p>
                <p className="font-mono text-[11px] text-zinc-500">
                  {k.key_prefix}… · {k.is_active ? "Active" : "Revoked"}
                </p>
              </div>
              {k.is_active && (
                <button
                  type="button"
                  onClick={() => handleRevoke(k.id)}
                  aria-label={`Revoke ${k.name}`}
                  className="rounded-md p-1.5 text-zinc-500 transition-transform duration-150 hover:scale-110 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSaveWebhook} className="mt-4 border-t border-zinc-100 pt-4">
        <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-700">
          <Webhook className="h-3.5 w-3.5 text-zinc-500" />
          Outbound Webhook URL (HTTPS)
        </label>
        <div className="mt-2 flex gap-2">
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://api.yourapp.com/webhooks/verilabel"
            className="min-w-0 flex-1 rounded-lg border border-white/70 bg-white/55 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-950 focus:bg-white/80 focus:outline-none"
          />
          <button
            type="submit"
            className="taste-btn liquid-glass-pill shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-white/80"
          >
            Save
          </button>
          <button
            type="button"
            onClick={handleTestWebhook}
            disabled={testingWebhook || !webhookUrl.trim()}
            className="taste-btn shrink-0 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-45"
          >
            {testingWebhook ? "Pinging..." : "Test"}
          </button>
        </div>
        {webhookSaved && (
          <p className="mt-1.5 text-[11px] text-emerald-700">{webhookSaved}</p>
        )}
        {webhookTestResult && (
          <p
            className={`mt-1.5 text-[11px] font-medium ${
              webhookTestResult.delivered ? "text-emerald-700" : "text-rose-600"
            }`}
          >
            {webhookTestResult.message}
          </p>
        )}
      </form>
    </section>
  );
}
