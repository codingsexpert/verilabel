"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { fetchHealthStatus, type HealthStatus } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/client", label: "Client Portal" },
  { href: "/workbench", label: "Team Workbench" },
];

export function Navbar() {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    fetchHealthStatus().then((data) => {
      if (!active) return;
      setHealth(data);
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-5 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight text-zinc-950"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-950 text-white shadow-xs">
              <ShieldCheck className="h-4 w-4 text-teal-400" />
            </span>
            VeriLabel
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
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

        <div className="flex items-center gap-3 text-xs">
          <a
            href="/VeriLabel_Hackathon_Deck.pptx"
            download="VeriLabel_Hackathon_Deck.pptx"
            className="hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5" />
            Pitch Deck
          </a>

          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              health
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : checked
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-zinc-200 bg-zinc-50 text-zinc-500"
            }`}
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
            <span className="hidden sm:inline">
              {health
                ? health.stripe_configured
                  ? "Stripe Sandbox"
                  : "Local Mode"
                : checked
                  ? "Offline"
                  : "Checking..."}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
