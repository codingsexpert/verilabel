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
    <header className="sticky top-0 z-30 border-b border-[#dfe1e6] bg-white">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-5 lg:gap-7">
          <Link
            href="/"
            className="font-brand inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-[17px] text-[#172b4d]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0c66e4] text-white">
              <ShieldCheck className="h-4 w-4 text-white" />
            </span>
            VeriLabel
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden shrink-0 items-center gap-1 lg:flex"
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
                    className={`relative inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors duration-150 ${
                      active
                        ? "bg-[#e9f2ff] text-[#0c66e4]"
                        : "text-[#44546f] hover:bg-[#f1f2f4] hover:text-[#172b4d]"
                    }`}
                  >
                    {item.label}
                    <ChevronDown
                      className={`h-3 w-3 transition-transform duration-150 ${
                        isOpen ? "rotate-180" : ""
                      } ${active ? "text-[#0c66e4]" : "text-[#626f86]"}`}
                    />
                  </Link>

                  {isOpen && (
                    <div
                      onMouseEnter={() => openNavHover(item.href)}
                      onMouseLeave={closeNavHover}
                      className="ads-card absolute left-0 top-full z-40 mt-2 w-72 rounded-lg p-2.5 shadow-lg"
                    >
                      <p className="px-2 pb-2 text-[11px] font-medium text-[#626f86]">
                        {item.summary}
                      </p>
                      <div className="flex flex-col gap-0.5 border-t border-[#dfe1e6] pt-1.5">
                        {item.sublinks.map((sub) => (
                          <Link
                            key={sub.label}
                            href={sub.href}
                            onClick={() => setHoveredNav(null)}
                            className="rounded-md px-2.5 py-2 transition-colors hover:bg-[#f1f2f4]"
                          >
                            <p className="text-xs font-semibold text-[#172b4d]">
                              {sub.label}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#626f86]">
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

        <div className="flex shrink-0 items-center gap-2 text-xs">
          <a
            href="/VeriLabel_Hackathon_Deck.pptx"
            download="VeriLabel_Hackathon_Deck.pptx"
            title="Download VeriLabel Pitch Deck (.pptx)"
            className="ads-btn-subtle hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5 text-[#0c66e4]" />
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
                className="ads-btn-subtle inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-xs font-medium"
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0c66e4] text-[10px] font-semibold text-white">
                  <User className="h-3 w-3" />
                </span>
                <span className="max-w-[130px] truncate">
                  {maskIdentity(auth.email, auth.phone, auth.role)}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#626f86] transition-transform duration-150 ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {menuOpen && (
                <div
                  onMouseEnter={openProfileHover}
                  onMouseLeave={closeProfileHover}
                  className="ads-card absolute right-0 top-full z-40 mt-2 w-60 rounded-lg p-2 shadow-lg"
                >
                  <div className="border-b border-[#dfe1e6] px-2.5 py-2">
                    <p className="truncate text-xs font-semibold text-[#172b4d]">
                      {maskIdentity(auth.email, auth.phone, auth.role)}
                    </p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] capitalize text-[#0c66e4]">
                      <Sparkles className="h-3 w-3" />
                      Role: {auth.role}
                    </p>
                  </div>

                  <div className="mt-1 flex flex-col gap-0.5">
                    <Link
                      href={auth.role === "annotator" ? "/workbench" : "/client"}
                      onClick={() => setMenuOpen(false)}
                      className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[#172b4d] hover:bg-[#f1f2f4]"
                    >
                      {auth.role === "annotator"
                        ? "Open Team Workbench"
                        : "Open Client Portal"}
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#ae2e24] hover:bg-[#ffeceb]"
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
              className="ads-btn-primary inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-xs font-semibold"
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
        className="grid grid-cols-3 gap-1.5 border-t border-[#dfe1e6] bg-[#f7f8f9] px-3 py-1.5 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`truncate whitespace-nowrap rounded-md px-2 py-1.5 text-center text-[12px] font-medium transition-colors ${
                active
                  ? "bg-[#e9f2ff] text-[#0c66e4]"
                  : "text-[#44546f] hover:bg-[#f1f2f4] hover:text-[#172b4d]"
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
