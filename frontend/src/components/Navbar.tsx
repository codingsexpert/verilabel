"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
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
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-5 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="text-[15px] font-semibold tracking-tight text-zinc-950"
          >
            VeriLabel
          </Link>

          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-500 hover:text-zinc-900"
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
            className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5" />
            Pitch Deck
          </a>

          <div
            className="flex items-center gap-1.5 text-zinc-500"
            title={
              health
                ? health.stripe_configured
                  ? "Backend online · Stripe Test Mode connected"
                  : "Backend online · Local Demo Mode"
                : "Connecting to backend"
            }
          >
            <span
              className={`h-2 w-2 rounded-full ${
                health
                  ? "bg-emerald-500"
                  : checked
                    ? "bg-rose-500"
                    : "bg-zinc-300"
              }`}
            />
            <span className="hidden text-[12px] sm:inline">
              {health
                ? health.stripe_configured
                  ? "Stripe Sandbox"
                  : "Local Mode"
                : checked
                  ? "Offline"
                  : "..."}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
