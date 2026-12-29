"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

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
    label: "Platform",
    summary: "Interactive Gold QA Simulator & billing architecture.",
    sublinks: [
      { label: "Live QA Simulator", desc: "Test pass vs $0 block billing", href: "/" },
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

export function Navbar() {
  const pathname = usePathname();
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const navCloseTimer = useRef<number | null>(null);

  function openNavHover(href: string) {
    if (navCloseTimer.current) window.clearTimeout(navCloseTimer.current);
    setHoveredNav(href);
  }

  function closeNavHover() {
    navCloseTimer.current = window.setTimeout(() => {
      setHoveredNav(null);
    }, 120);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-950/8 bg-[#fbf8f0]/88 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-7 lg:gap-9">
          <Link
            href="/"
            className="font-brand inline-flex shrink-0 items-center whitespace-nowrap text-[19px] text-zinc-950"
          >
            VeriLabel
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden shrink-0 items-center gap-6 lg:flex"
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
                    className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap text-[13px] transition-colors duration-150 ${
                      active
                        ? "font-semibold text-zinc-950"
                        : "font-medium text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    {item.label}
                    <ChevronDown
                      className={`h-3 w-3 transition-transform duration-150 ${
                        isOpen ? "rotate-180" : ""
                      } ${active ? "text-zinc-950" : "text-zinc-500"}`}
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

        <div className="flex shrink-0 items-center gap-2 text-xs">
          <ThemeToggle />
          <a
            href="/VeriLabel_Product_Deck.pptx"
            download="VeriLabel_Product_Deck.pptx"
            title="Download VeriLabel Pitch Deck (.pptx)"
            className="group hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-950/10 bg-white/90 px-3 font-medium text-zinc-800 shadow-2xs transition-colors duration-150 hover:bg-white hover:text-zinc-950 sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5 text-zinc-600 transition-transform duration-200 group-hover:translate-y-0.5" />
            Pitch Deck
          </a>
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
