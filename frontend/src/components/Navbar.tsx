"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  LogOut,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import {
  fetchAuthMe,
  setAuthToken,
  type AuthSessionInfo,
} from "@/lib/api";
import { getSupabaseClient } from "@/lib/supabase";

interface NavSubLink {
  label: string;
  desc: string;
  href: string;
}

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  summary: string;
  sublinks: NavSubLink[];
}> = [
  {
    href: "/",
    label: "Overview",
    summary: "Interactive Gold QA Simulator & platform architecture.",
    sublinks: [
      { label: "Live QA Simulator", desc: "Test pass vs $0 block billing", href: "/" },
      { label: "Sign in / Switch Role", desc: "Google, Phone OTP, or Dev login", href: "/login" },
    ],
  },
  {
    href: "/client",
    label: "Client Portal",
    summary: "Manage batches, billing, consensus audits & API keys.",
    sublinks: [
      { label: "Batches & Certificates", desc: "Inspect QA & SHA-256 proofs", href: "/client" },
      { label: "Billing & Credit Notes", desc: "Live Stripe meters & invoices", href: "/client" },
      { label: "Developer API & Webhooks", desc: "Manage X-API-Key & endpoints", href: "/client" },
    ],
  },
  {
    href: "/workbench",
    label: "Team Workbench",
    summary: "Label tasks with Gemini AI routing & speed-trap guard.",
    sublinks: [
      { label: "Active Labelling Queue", desc: "One-by-one or list view (keys 1–4)", href: "/workbench" },
      { label: "AI Confidence Routing", desc: "Fast-track ≥90% vs Human Review", href: "/workbench" },
    ],
  },
];

function maskIdentity(
  email?: string | null,
  phone?: string | null,
  role?: string
): string {
  if (email && email.includes("@")) {
    const [local, domain] = email.split("@");
    const prefix = local.slice(0, 2);
    return `${prefix}***@${domain}`;
  }
  if (phone && phone.length >= 4) {
    return `${phone.slice(0, 3)}••••${phone.slice(-4)}`;
  }
  return role || "Account";
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [auth, setAuth] = useState<AuthSessionInfo | null>(null);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const navCloseTimer = useRef<number | null>(null);
  const profileCloseTimer = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthMe()
      .catch(() => null)
      .then((authData) => {
        if (!active) return;
        setAuth(authData);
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

  function openNavHover(href: string) {
    if (navCloseTimer.current) window.clearTimeout(navCloseTimer.current);
    setHoveredNav(href);
  }

  function closeNavHover() {
    navCloseTimer.current = window.setTimeout(() => {
      setHoveredNav(null);
    }, 120);
  }

  function openProfileHover() {
    if (profileCloseTimer.current) window.clearTimeout(profileCloseTimer.current);
    setMenuOpen(true);
  }

  function closeProfileHover() {
    profileCloseTimer.current = window.setTimeout(() => {
      setMenuOpen(false);
    }, 140);
  }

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
    <header className="sticky top-0 z-30 border-b border-white/65 bg-gradient-to-r from-rose-100/30 via-[#fbf8f0]/80 to-indigo-100/35 backdrop-blur-md shadow-[inset_0_-1px_0_rgba(186,156,94,0.12),0_4px_20px_-8px_rgba(72,54,20,0.08)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-5 lg:gap-7">
          <Link
            href="/"
            className="font-brand inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[18px] text-zinc-950"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-indigo-950 text-white shadow-sm">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </span>
            VeriLabel
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden shrink-0 items-center gap-1 rounded-xl border border-white/70 bg-white/45 p-1 backdrop-blur-sm lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              const isOpen = hoveredNav === item.href;
              return (
                <div
                  key={item.href}
                  className="relative"
                  onMouseEnter={() => openNavHover(item.href)}
                  onMouseLeave={closeNavHover}
                >
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setHoveredNav(null)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-medium transition-all duration-150 ${
                      active
                        ? "vl-btn-primary"
                        : "text-zinc-700 hover:bg-zinc-950/6 hover:text-zinc-950"
                    }`}
                  >
                    {item.label}
                    <ChevronDown
                      className={`h-3 w-3 transition-transform duration-150 ${
                        isOpen ? "rotate-180" : ""
                      } ${active ? "text-white/80" : "text-zinc-500"}`}
                    />
                  </Link>

                  {isOpen && (
                    <div
                      onMouseEnter={() => openNavHover(item.href)}
                      onMouseLeave={closeNavHover}
                      className="absolute left-0 top-full z-50 mt-2.5 w-72 rounded-2xl border border-zinc-950/10 bg-[#fdfaf2]/96 p-3 shadow-[0_18px_40px_-12px_rgba(24,20,10,0.22)] backdrop-blur-xl"
                    >
                      <p className="px-2 pb-2 text-[11px] font-medium text-zinc-600">
                        {item.summary}
                      </p>
                      <div className="flex flex-col gap-1 border-t border-zinc-950/8 pt-2">
                        {item.sublinks.map((sub) => (
                          <Link
                            key={sub.label}
                            href={sub.href}
                            onClick={() => setHoveredNav(null)}
                            className="rounded-xl px-2.5 py-2 transition-colors hover:bg-zinc-950/5"
                          >
                            <p className="text-xs font-semibold text-zinc-950">
                              {sub.label}
                            </p>
                            <p className="mt-0.5 text-[11px] text-zinc-600">
                              {sub.desc}
                            </p>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 text-xs">
          <a
            href="/VeriLabel_Hackathon_Deck.pptx"
            download="VeriLabel_Hackathon_Deck.pptx"
            title="Download VeriLabel Pitch Deck (.pptx)"
            className="liquid-glass-pill hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 font-medium text-zinc-800 transition-colors duration-150 hover:bg-white/80 hover:text-zinc-950 sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5 text-indigo-600" />
            Pitch Deck
          </a>

          {auth?.authenticated ? (
            <div
              ref={menuRef}
              className="relative"
              onMouseEnter={openProfileHover}
              onMouseLeave={closeProfileHover}
            >
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="liquid-glass-pill inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-white/80"
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-semibold text-white">
                  <User className="h-3 w-3" />
                </span>
                <span className="max-w-[130px] truncate">
                  {maskIdentity(auth.email, auth.phone, auth.role)}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-zinc-500 transition-transform duration-150 ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {menuOpen && (
                <div
                  onMouseEnter={openProfileHover}
                  onMouseLeave={closeProfileHover}
                  className="absolute right-0 top-full z-50 mt-2.5 w-64 rounded-2xl border border-zinc-950/10 bg-[#fdfaf2]/96 p-2.5 shadow-[0_18px_40px_-12px_rgba(24,20,10,0.22)] backdrop-blur-xl"
                >
                  <div className="border-b border-zinc-950/8 px-2.5 py-2">
                    <p className="truncate text-xs font-semibold text-zinc-950">
                      {maskIdentity(auth.email, auth.phone, auth.role)}
                    </p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] capitalize text-indigo-700">
                      <Sparkles className="h-3 w-3" />
                      Role: {auth.role}
                    </p>
                  </div>

                  <div className="mt-1.5 flex flex-col gap-1">
                    <Link
                      href={auth.role === "annotator" ? "/workbench" : "/client"}
                      onClick={() => setMenuOpen(false)}
                      className="rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-800 hover:bg-white/75 hover:text-zinc-950"
                    >
                      {auth.role === "annotator"
                        ? "Open Team Workbench"
                        : "Open Client Portal"}
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50/80"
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
              className="vl-btn-primary inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-medium transition-all"
            >
              <User className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </Link>
          )}
        </div>
      </div>

      {/* Mobile & Tablet Tab Row (< 1024px) */}
      <nav
        aria-label="Mobile navigation"
        className="grid grid-cols-3 gap-1.5 border-t border-white/55 bg-white/30 px-3 py-2 lg:hidden"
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
                  ? "vl-btn-primary"
                  : "text-zinc-700 hover:bg-white/50 hover:text-zinc-950"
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
