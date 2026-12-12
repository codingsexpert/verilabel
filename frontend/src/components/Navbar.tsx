"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchHealthStatus, type HealthStatus } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/client", label: "Client Portal" },
  { href: "/workbench", label: "Annotator Workbench" },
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
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="text-sm font-semibold tracking-tight text-zinc-950"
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
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {health && (
            <span
              className={`hidden rounded-full px-2.5 py-0.5 font-medium sm:inline-flex ${
                health.stripe_configured
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              {health.stripe_configured ? "Stripe Test Live" : "Stripe Keys Pending"}
            </span>
          )}

          <div className="flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1">
            <span
              className={`h-2 w-2 rounded-full ${
                health
                  ? "bg-emerald-500"
                  : checked
                    ? "bg-rose-500"
                    : "bg-zinc-300"
              }`}
            />
            <span className="font-medium text-zinc-700">
              {health ? "API Online" : checked ? "API Offline" : "Connecting"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
