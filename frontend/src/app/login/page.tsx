"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Phone, ShieldCheck } from "lucide-react";
import {
  devLogin,
  fetchAuthMe,
  setAuthToken,
  type AuthSessionInfo,
} from "@/lib/api";
import { getSupabaseClient } from "@/lib/supabase";

const PENDING_ROLE_KEY = "verilabel_pending_role";

export default function LoginPage() {
  const router = useRouter();
  const [role, setRole] = useState<"client" | "annotator">("client");
  const [phone, setPhone] = useState("+91");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [email, setEmail] = useState("founder@novavoice.ai");
  const [session, setSession] = useState<AuthSessionInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const sb = getSupabaseClient();

    async function syncSession() {
      let targetRole: string | null = null;
      if (sb) {
        const { data } = await sb.auth.getSession();
        if (data.session?.access_token) {
          setAuthToken(data.session.access_token);
          const pendingRole = window.localStorage.getItem(PENDING_ROLE_KEY);
          if (pendingRole === "annotator" || pendingRole === "client") {
            window.localStorage.removeItem(PENDING_ROLE_KEY);
            targetRole = pendingRole;
          }
        }
      }

      if (targetRole && active) {
        router.replace(targetRole === "annotator" ? "/workbench" : "/client");
        router.refresh();
        return;
      }

      try {
        const me = await fetchAuthMe();
        if (!active) return;
        if (me?.authenticated) {
          router.replace(me.role === "annotator" ? "/workbench" : "/client");
          router.refresh();
          return;
        }
        setSession(me);
      } catch {
        if (active) setSession(null);
      }
    }

    syncSession();

    const sub = sb?.auth.onAuthStateChange((event, sbSession) => {
      if (
        (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") &&
        sbSession?.access_token
      ) {
        setAuthToken(sbSession.access_token);
        const pendingRole = window.localStorage.getItem(PENDING_ROLE_KEY);
        window.localStorage.removeItem(PENDING_ROLE_KEY);
        const dest = pendingRole === "annotator" ? "/workbench" : "/client";
        router.replace(dest);
        router.refresh();
      }
    });

    return () => {
      active = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [router]);

  async function handleGoogleSignIn() {
    setError(null);
    setNotice(null);
    const sb = getSupabaseClient();
    if (!sb) {
      setError("Supabase URL or Publishable Key is not configured.");
      return;
    }
    setBusy(true);
    window.localStorage.setItem(PENDING_ROLE_KEY, role);
    const { error: oauthErr } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/login`,
      },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      setBusy(false);
    }
  }

  function normalizePhoneE164(raw: string): string {
    const stripped = raw.replace(/[\s\-()]/g, "");
    if (/^\d{10}$/.test(stripped)) return `+91${stripped}`;
    if (!stripped.startsWith("+") && /^\d{11,15}$/.test(stripped)) {
      return `+${stripped}`;
    }
    return stripped;
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const formattedPhone = normalizePhoneE164(phone.trim());
    if (!/^\+\d{10,15}$/.test(formattedPhone)) {
      setError("Enter a valid mobile number with country code (e.g. +919876543210).");
      return;
    }
    setPhone(formattedPhone);

    const sb = getSupabaseClient();
    if (!sb) {
      setError("Supabase URL or Publishable Key is not configured.");
      return;
    }
    setBusy(true);
    const { error: otpErr } = await sb.auth.signInWithOtp({
      phone: formattedPhone,
      options: { data: { role } },
    });
    setBusy(false);
    if (otpErr) {
      const msg = otpErr.message || "";
      if (
        msg.toLowerCase().includes("unsupported phone provider") ||
        msg.toLowerCase().includes("phone") && msg.toLowerCase().includes("disabled")
      ) {
        setError(
          "Phone OTP is disabled in Supabase (no SMS provider configured). Enable Phone + Twilio/SMS in Supabase Dashboard → Authentication → Providers → Phone, or use Continue with Google."
        );
      } else {
        setError(msg);
      }
      return;
    }
    setOtpSent(true);
    setNotice(`OTP sent to ${formattedPhone}. Enter the 6-digit code below.`);
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const formattedPhone = normalizePhoneE164(phone.trim());
    const sb = getSupabaseClient();
    if (!sb) return;
    setBusy(true);
    window.localStorage.setItem(PENDING_ROLE_KEY, role);
    const { data, error: verifyErr } = await sb.auth.verifyOtp({
      phone: formattedPhone,
      token: otp.trim(),
      type: "sms",
    });
    setBusy(false);
    if (verifyErr) {
      setError(verifyErr.message);
      return;
    }
    if (data.session?.access_token) {
      setAuthToken(data.session.access_token);
      window.localStorage.removeItem(PENDING_ROLE_KEY);
      router.replace(role === "annotator" ? "/workbench" : "/client");
      router.refresh();
    }
  }

  async function handleDevSignIn(e: React.FormEvent) {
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

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
      <div className="liquid-glass rounded-2xl p-6 sm:p-7">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-zinc-950">
              Sign in to VeriLabel
            </h1>
            <p className="text-xs text-zinc-500">
              Google, Phone OTP, or workspace role login
            </p>
          </div>
        </div>

        {session?.authenticated ? (
          <div className="mt-6 rounded-xl border border-white/70 bg-white/50 p-5 text-center text-xs text-zinc-700">
            Signed in as{" "}
            <span className="font-semibold text-zinc-950">
              {session.email || session.phone}
            </span>
            . Redirecting to your workspace...
          </div>
        ) : (
          <>
            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {error}
              </div>
            )}

            {notice && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                {notice}
              </div>
            )}

            {/* Role Selector */}
            <div className="mt-5 flex flex-col gap-1.5 text-xs font-medium text-zinc-700">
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
                      {r === "client" ? "Batches & Stripe" : "Workbench only"}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Google OAuth Button */}
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="taste-btn mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-xs font-medium text-zinc-900 shadow-2xs hover:bg-zinc-50 disabled:opacity-50"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.05v3.14C3.06 21.14 7.21 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.03 14.01c-.25-.73-.39-1.51-.39-2.31s.14-1.58.39-2.31V6.25H1.05C.38 7.59 0 9.1 0 10.7s.38 3.11 1.05 4.45l3.98-1.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.06 2.86 1.05 7.05l3.98 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
                />
              </svg>
              Continue with Google
            </button>

            {/* Phone Number + OTP Sign-In */}
            <form
              onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}
              className="mt-4 flex flex-col gap-2.5 border-t border-zinc-100 pt-4"
            >
              <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                <Phone className="h-3.5 w-3.5 text-zinc-500" />
                Phone Number (SMS OTP)
              </label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none"
                />
                {!otpSent && (
                  <button
                    type="submit"
                    disabled={busy}
                    className="taste-btn shrink-0 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Send OTP
                  </button>
                )}
              </div>

              {otpSent && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="6-digit OTP"
                    className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="taste-btn shrink-0 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Verify OTP
                  </button>
                </div>
              )}
            </form>

            {/* Local Dev Quick Switcher */}
            {session?.auth_enforced === false && (
              <form
                onSubmit={handleDevSignIn}
                className="mt-5 flex flex-col gap-2.5 border-t border-white/60 pt-4"
              >
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-600">
                  Dev Role Login (Local)
                </p>
                <div className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-white/70 bg-white/55 px-3 py-1.5 text-xs text-zinc-950 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="taste-btn liquid-glass-pill shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-white/80 disabled:opacity-50"
                  >
                    Dev Sign In
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
