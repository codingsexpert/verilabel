"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Mail,
  Phone,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import {
  devLogin,
  fetchAuthMe,
  sendEmailOtp,
  sendPhoneOtp,
  setAuthToken,
  verifyEmailOtp,
  verifyPhoneOtp,
  type AuthSessionInfo,
} from "@/lib/api";
import { getSupabaseClient } from "@/lib/supabase";

const PENDING_ROLE_KEY = "verilabel_pending_role";

export default function LoginPage() {
  const router = useRouter();
  const [role, setRole] = useState<"client" | "annotator">("client");
  const [otpChannel, setOtpChannel] = useState<"email" | "phone">("email");
  const [otpEmail, setOtpEmail] = useState("");
  const [phone, setPhone] = useState("+91");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");
  const [otpExpiresIn, setOtpExpiresIn] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [devEmail, setDevEmail] = useState("founder@novavoice.ai");
  const [session, setSession] = useState<AuthSessionInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  useEffect(() => {
    if (!otpSent || otpExpiresIn <= 0) return;
    const id = setTimeout(() => setOtpExpiresIn((prev) => prev - 1), 1000);
    return () => clearTimeout(id);
  }, [otpSent, otpExpiresIn]);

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
        resetOtpState();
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

  function resetOtpState() {
    setOtpSent(false);
    setOtp("");
    setChallengeToken("");
    setOtpExpiresIn(0);
    setNotice(null);
    setError(null);
    setResendCooldown(0);
  }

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

  async function requestOtp() {
    setError(null);
    setNotice(null);

    if (otpChannel === "email") {
      const cleanEmail = otpEmail.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
        setError("Enter a valid email address (e.g. you@gmail.com).");
        return;
      }
      setOtpEmail(cleanEmail);
      setBusy(true);
      try {
        const res = await sendEmailOtp(cleanEmail, role);
        setChallengeToken(res.challenge_token);
        setOtpSent(true);
        setOtp("");
        setOtpExpiresIn(res.expires_in_seconds || 30);
        setResendCooldown(res.expires_in_seconds || 30);
        setNotice(`6-digit OTP sent to ${res.email}. Expires in 30 seconds.`);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not send email OTP. Please try again."
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    const formattedPhone = normalizePhoneE164(phone.trim());
    if (!/^\+\d{10,15}$/.test(formattedPhone)) {
      setError(
        "Enter a valid 10-digit mobile number or include country code (e.g. +919876543210)."
      );
      return;
    }
    setPhone(formattedPhone);
    setBusy(true);
    try {
      const res = await sendPhoneOtp(formattedPhone, role);
      setChallengeToken(res.challenge_token);
      setOtpSent(true);
      setOtp("");
      setOtpExpiresIn(res.expires_in_seconds || 30);
      setResendCooldown(res.expires_in_seconds || 30);
      setNotice(`6-digit OTP sent via SMS to ${res.phone}. Expires in 30 seconds.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send OTP. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    await requestOtp();
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (otpExpiresIn <= 0) {
      setError("OTP expired after 30 seconds. Please click Resend OTP.");
      return;
    }
    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("Please enter the 6-digit numeric OTP.");
      return;
    }
    setBusy(true);
    try {
      if (otpChannel === "email") {
        const res = await verifyEmailOtp(
          otpEmail.trim().toLowerCase(),
          cleanOtp,
          challengeToken,
          role
        );
        resetOtpState();
        router.replace(res.role === "annotator" ? "/workbench" : "/client");
        router.refresh();
      } else {
        const formattedPhone = normalizePhoneE164(phone.trim());
        const res = await verifyPhoneOtp(
          formattedPhone,
          cleanOtp,
          challengeToken,
          role
        );
        resetOtpState();
        router.replace(res.role === "annotator" ? "/workbench" : "/client");
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Incorrect OTP. Please check and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDevSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await devLogin(devEmail.trim(), role);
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
      <div className="liquid-glass overflow-hidden rounded-2xl">
        {/* Card Header */}
        <div className="border-b border-zinc-950/8 px-6 py-5">
          <h1 className="text-xl font-semibold text-zinc-950">
            Sign in to VeriLabel
          </h1>
          <p className="mt-1 text-xs text-zinc-600">
            Every account gets its own isolated workspace &amp; data.
          </p>
        </div>

        <div className="p-6">
          {session?.authenticated ? (
            <div className="rounded-xl border border-zinc-950/10 bg-white/75 p-5 text-center text-xs text-zinc-700">
              Signed in as{" "}
              <span className="font-semibold text-zinc-950">
                {session.email || session.phone}
              </span>
              . Redirecting to your workspace...
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="mb-4 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>{notice}</span>
                </div>
              )}

              {/* Workspace Role Selector */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-700">
                  Workspace Role
                </span>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-950/10 bg-white/60 p-1">
                  {(["client", "annotator"] as const).map((r) => {
                    const active = role === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setRole(r);
                          setDevEmail(
                            r === "client"
                              ? "founder@novavoice.ai"
                              : "worker@verilabel.ai"
                          );
                        }}
                        className={`taste-btn rounded-lg px-3 py-2 text-left text-xs transition-all ${
                          active
                            ? "vl-btn-primary border-orange-800 shadow-xs"
                            : "text-zinc-700 hover:bg-white/80 hover:text-zinc-950"
                        }`}
                      >
                        <div className="font-semibold capitalize">{r}</div>
                        <div
                          className={`text-[11px] ${
                            active ? "text-white/85" : "text-zinc-600"
                          }`}
                        >
                          {r === "client"
                            ? "Batches & billing"
                            : "Label & earn payouts"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Google OAuth */}
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="taste-btn mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-950/12 bg-white px-4 py-2.5 text-xs font-medium text-zinc-900 shadow-2xs hover:bg-zinc-50 disabled:opacity-50"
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
                    d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.06 2.86 1.05 7.05l3.98 1.14C6.01 6.94 8.76 4.75 12 4.75Z"
                  />
                </svg>
                Continue with Google
              </button>

              {/* Divider */}
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-zinc-950/10" />
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  or sign in with otp
                </span>
                <div className="h-px flex-1 bg-zinc-950/10" />
              </div>

              {/* Email / Phone OTP Channel Switcher */}
              <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-zinc-950/10 bg-white/55 p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setOtpChannel("email");
                    resetOtpState();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors ${
                    otpChannel === "email"
                      ? "bg-white text-zinc-950 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpChannel("phone");
                    resetOtpState();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors ${
                    otpChannel === "phone"
                      ? "bg-white text-zinc-950 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" />
                  Mobile OTP
                </button>
              </div>

              {/* Email or Phone OTP Form */}
              <form
                onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}
                className="flex flex-col gap-2.5"
              >
                <div className="flex gap-2">
                  {otpChannel === "email" ? (
                    <input
                      type="email"
                      required
                      disabled={otpSent}
                      value={otpEmail}
                      onChange={(e) => setOtpEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="min-w-0 flex-1 rounded-lg border border-zinc-950/12 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-orange-700 focus:outline-none disabled:opacity-65"
                    />
                  ) : (
                    <input
                      type="tel"
                      required
                      disabled={otpSent}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="min-w-0 flex-1 rounded-lg border border-zinc-950/12 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-orange-700 focus:outline-none disabled:opacity-65"
                    />
                  )}
                  {!otpSent && (
                    <button
                      type="submit"
                      disabled={busy}
                      className="group taste-btn vl-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium disabled:opacity-50"
                    >
                      {busy ? "Sending..." : "Send OTP"}
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </button>
                  )}
                </div>

                {otpSent && (
                  <div className="mt-1 flex flex-col gap-2.5 rounded-xl border border-zinc-950/10 bg-white/70 p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-zinc-600">
                        Enter code from your device
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          otpExpiresIn > 0 ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {otpExpiresIn > 0
                          ? `Expires in ${otpExpiresIn}s`
                          : "OTP expired"}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        autoFocus
                        required
                        value={otp}
                        onChange={(e) =>
                          setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="Enter 6-digit OTP"
                        className="min-w-0 flex-1 rounded-lg border border-zinc-950/12 bg-white px-3 py-2 font-mono text-xs tracking-widest text-zinc-950 focus:border-orange-700 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busy || otp.length !== 6 || otpExpiresIn <= 0}
                        className="taste-btn vl-btn-primary shrink-0 rounded-lg px-4 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? "Verifying..." : "Verify"}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-600">
                      <button
                        type="button"
                        onClick={resetOtpState}
                        className="hover:text-zinc-950 hover:underline"
                      >
                        {otpChannel === "email"
                          ? "Change email"
                          : "Change number"}
                      </button>
                      <button
                        type="button"
                        disabled={busy || resendCooldown > 0}
                        onClick={() => void requestOtp()}
                        className="inline-flex items-center gap-1 font-medium hover:text-zinc-950 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {resendCooldown > 0
                          ? `Resend in ${resendCooldown}s`
                          : "Resend OTP"}
                      </button>
                    </div>
                  </div>
                )}
              </form>

              {/* Local Dev Quick Switcher */}
              {session?.auth_enforced === false && (
                <form
                  onSubmit={handleDevSignIn}
                  className="mt-5 flex flex-col gap-2.5 border-t border-zinc-950/8 pt-4"
                >
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-600">
                    Dev Role Login (Local)
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      required
                      value={devEmail}
                      onChange={(e) => setDevEmail(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-zinc-950/12 bg-white px-3 py-1.5 text-xs text-zinc-950 focus:border-orange-700 focus:outline-none"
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
      </div>
    </main>
  );
}
