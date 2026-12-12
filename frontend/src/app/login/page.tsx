"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import {
  devLogin,
  fetchAuthMe,
  setAuthToken,
  type AuthSessionInfo,
} from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("founder@novavoice.ai");
  const [role, setRole] = useState<"client" | "annotator">("client");
  const [session, setSession] = useState<AuthSessionInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAuthMe()
      .then(setSession)
      .catch(() => setSession(null));
  }, []);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await devLogin(email.trim(), role);
      router.push(res.role === "annotator" ? "/workbench" : "/client");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  function handleSignOut() {
    setAuthToken(null);
    setSession({ authenticated: false, auth_enforced: false, role: "anonymous_dev" });
    router.refresh();
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-zinc-950">
              Sign in to VeriLabel
            </h1>
            <p className="text-xs text-zinc-500">
              Role-based access for Clients &amp; Annotators
            </p>
          </div>
        </div>

        {session?.authenticated && (
          <div className="mt-5 flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs">
            <div>
              <p className="font-medium text-zinc-900">{session.email}</p>
              <p className="text-zinc-500">Active role: {session.role}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="taste-btn rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-100"
            >
              Sign out
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSignIn} className="mt-5 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
            Work Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-zinc-950 focus:outline-none"
            />
          </label>

          <div className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
            Workspace Role
            <div className="grid grid-cols-2 gap-2">
              {(["client", "annotator"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRole(r);
                    setEmail(
                      r === "client"
                        ? "founder@novavoice.ai"
                        : "worker@verilabel.ai"
                    );
                  }}
                  className={`taste-btn rounded-lg border px-3 py-2 text-left text-xs font-medium ${
                    role === r
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  <div className="capitalize">{r}</div>
                  <div
                    className={`text-[11px] font-normal ${
                      role === r ? "text-zinc-300" : "text-zinc-500"
                    }`}
                  >
                    {r === "client"
                      ? "Batches, Gold QA & Stripe"
                      : "Workbench labelling only"}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="taste-btn mt-1 rounded-lg bg-zinc-950 px-4 py-2.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {busy ? "Signing in..." : `Continue as ${role}`}
          </button>
        </form>
      </div>
    </main>
  );
}
