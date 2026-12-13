"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, LogOut, ShieldCheck, User } from "lucide-react";
import {
  fetchAuthMe,
  fetchHealthStatus,
  setAuthToken,
  type AuthSessionInfo,
  type HealthStatus,
} from "@/lib/api";
import { getSupabaseClient } from "@/lib/supabase";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/client", label: "Client Portal" },
  { href: "/workbench", label: "Team Workbench" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [auth, setAuth] = useState<AuthSessionInfo | null>(null);
  const [checked, setChecked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchHealthStatus(),
      fetchAuthMe().catch(() => null),
    ]).then(([healthData, authData]) => {
      if (!active) return;
      setHealth(healthData);
      setAuth(authData);
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  async function handleSignOut() {
    const sb = getSupabaseClient();
    if (sb) await sb.auth.signOut();
    setAuthToken(null);
    setAuth({ authenticated: false, auth_enforced: false, role: "anonymous_dev" });
    setMenuOpen(false);
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-4 lg:gap-6">
          <Link
            href="/"
            className="font-brand inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-[17px] text-zinc-950"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-950 text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </span>
            VeriLabel
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden shrink-0 items-center gap-1 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
                    active
                      ? "bg-zinc-950 text-white"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-xs">
          <a
            href="/VeriLabel_Hackathon_Deck.pptx"
            download="VeriLabel_Hackathon_Deck.pptx"
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5 text-zinc-500" />
            Pitch Deck
          </a>

          <div
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700"
            title={
              health
                ? health.stripe_configured
                  ? "Backend online · Stripe Test Mode connected"
                  : "Backend online · Local Demo Mode"
                : "Connecting to backend"
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health
                  ? "bg-emerald-500"
                  : checked
                    ? "bg-rose-500"
                    : "bg-zinc-400"
              }`}
            />
            <span>
              {health
                ? health.stripe_configured
                  ? "Stripe"
                  : "Local"
                : checked
                  ? "Offline"
                  : "..."}
            </span>
          </div>

          {auth?.authenticated ? (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-800 transition-colors hover:bg-zinc-100"
              >
                <User className="h-3 w-3 text-zinc-600" />
                <span className="max-w-[120px] truncate">
                  {auth.email || auth.phone || auth.role}
                </span>
                <ChevronDown className="h-3 w-3 text-zinc-400" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 z-40 mt-2 w-60 rounded-xl border border-zinc-200 bg-white p-2 shadow-lg">
                  <div className="border-b border-zinc-100 px-2.5 py-2">
                    <p className="truncate text-xs font-semibold text-zinc-950">
                      {auth.email || auth.phone}
                    </p>
                    <p className="mt-0.5 text-[11px] capitalize text-zinc-500">
                      Role: {auth.role}
                    </p>
                  </div>

                  <div className="mt-1 flex flex-col gap-0.5">
                    <Link
                      href={auth.role === "annotator" ? "/workbench" : "/client"}
                      onClick={() => setMenuOpen(false)}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                    >
                      {auth.role === "annotator"
                        ? "Open Workbench"
                        : "Open Client Portal"}
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
            >
              <User className="h-3 w-3 text-zinc-500" />
              <span>Sign in</span>
            </Link>
          )}
        </div>
      </div>

      {/* Mobile & Tablet Tab Row (< 1024px) */}
      <nav
        aria-label="Mobile navigation"
        className="grid grid-cols-3 gap-1.5 border-t border-zinc-200/70 bg-zinc-50/90 px-3 py-2 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`truncate whitespace-nowrap rounded-lg px-2 py-1.5 text-center text-[12px] font-medium transition-colors ${
                active
                  ? "bg-white text-zinc-950 shadow-2xs ring-1 ring-zinc-200"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
