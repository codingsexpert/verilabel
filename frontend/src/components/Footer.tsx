import Link from "next/link";
import { Download, Mail, ShieldCheck } from "lucide-react";

/**
 * Update these URLs with your actual social / platform links.
 */
export const SOCIAL_LINKS = [
  {
    name: "GitHub",
    href: "https://github.com/codingsexpert",
    external: true,
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        />
      </svg>
    ),
  },
  {
    name: "LinkedIn",
    href: "https://www.linkedin.com/in/mukesh-singh-36b025326",
    external: true,
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
      </svg>
    ),
  },
  {
    name: "Discord",
    href: "https://discord.gg/7zS3fSrg",
    external: true,
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
      </svg>
    ),
  },
  {
    name: "X",
    href: "https://x.com/codings_expert",
    external: true,
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    name: "Email",
    href: "mailto:mukeshcodingsexpert@gmail.com",
    external: false,
    icon: <Mail className="h-4 w-4" aria-hidden="true" />,
  },
];

export function Footer() {
  return (
    <footer className="mt-8 w-full border-t border-white/65 bg-[#fbf8f0]/75 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
          {/* Brand + Social Icons */}
          <div className="lg:max-w-xs">
            <Link
              href="/"
              className="font-brand inline-flex items-center gap-2 text-[17px] text-zinc-950"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-950 text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              </span>
              VeriLabel
            </Link>
            <p className="mt-3 max-w-xs text-[12px] leading-relaxed text-zinc-600">
              Quality-gated AI data labelling. Hidden gold benchmarks verify
              every batch before billing — zero charge on failed quality.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {SOCIAL_LINKS.map((item) => (
                <a
                  key={item.name}
                  href={item.href}
                  target={item.external ? "_blank" : undefined}
                  rel={item.external ? "noopener noreferrer" : undefined}
                  aria-label={item.name}
                  title={item.name}
                  className="liquid-glass-pill inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-700 transition-all duration-150 hover:bg-zinc-950 hover:text-white"
                >
                  {item.icon}
                </a>
              ))}
            </div>
          </div>

          {/* 4 Columns Always Side-by-Side (Mobile + Desktop) */}
          <div className="grid flex-1 grid-cols-4 gap-3 sm:gap-8 lg:max-w-3xl">
            {/* Column 1: Platform */}
            <div className="min-w-0">
              <h3 className="truncate text-[11px] font-semibold text-zinc-900 sm:text-[12px]">
                Platform
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-[11px] text-zinc-600 sm:mt-3 sm:space-y-2 sm:text-[12px]">
                <li>
                  <Link href="/" className="block truncate transition-colors hover:text-zinc-950">
                    Overview
                  </Link>
                </li>
                <li>
                  <Link href="/client" className="block truncate transition-colors hover:text-zinc-950">
                    Client Portal
                  </Link>
                </li>
                <li>
                  <Link href="/workbench" className="block truncate transition-colors hover:text-zinc-950">
                    Workbench
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="block truncate transition-colors hover:text-zinc-950">
                    Sign in
                  </Link>
                </li>
              </ul>
            </div>

            {/* Column 2: Quality Engine */}
            <div className="min-w-0">
              <h3 className="truncate text-[11px] font-semibold text-zinc-900 sm:text-[12px]">
                Quality
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-[11px] text-zinc-600 sm:mt-3 sm:space-y-2 sm:text-[12px]">
                <li>
                  <Link href="/" className="block truncate transition-colors hover:text-zinc-950">
                    Gold QA Gate
                  </Link>
                </li>
                <li>
                  <Link href="/workbench" className="block truncate transition-colors hover:text-zinc-950">
                    AI Routing
                  </Link>
                </li>
                <li>
                  <Link href="/workbench" className="block truncate transition-colors hover:text-zinc-950">
                    Speed Guard
                  </Link>
                </li>
                <li>
                  <Link href="/client" className="block truncate transition-colors hover:text-zinc-950">
                    Consensus
                  </Link>
                </li>
              </ul>
            </div>

            {/* Column 3: Resources */}
            <div className="min-w-0">
              <h3 className="truncate text-[11px] font-semibold text-zinc-900 sm:text-[12px]">
                Resources
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-[11px] text-zinc-600 sm:mt-3 sm:space-y-2 sm:text-[12px]">
                <li>
                  <a
                    href="/VeriLabel_Hackathon_Deck.pptx"
                    download="VeriLabel_Hackathon_Deck.pptx"
                    className="inline-flex max-w-full items-center gap-1 truncate transition-colors hover:text-zinc-950"
                  >
                    <Download className="h-3 w-3 shrink-0 text-zinc-500" />
                    <span className="truncate">Pitch Deck</span>
                  </a>
                </li>
                <li>
                  <Link href="/client" className="block truncate transition-colors hover:text-zinc-950">
                    API Keys
                  </Link>
                </li>
                <li>
                  <Link href="/client" className="block truncate transition-colors hover:text-zinc-950">
                    HF JSONL
                  </Link>
                </li>
                <li>
                  <a
                    href="/api/health"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate transition-colors hover:text-zinc-950"
                  >
                    API Status
                  </a>
                </li>
              </ul>
            </div>

            {/* Column 4: Connect */}
            <div className="min-w-0">
              <h3 className="truncate text-[11px] font-semibold text-zinc-900 sm:text-[12px]">
                Connect
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-[11px] text-zinc-600 sm:mt-3 sm:space-y-2 sm:text-[12px]">
                <li>
                  <a
                    href="https://github.com/codingsexpert/verilabel"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate transition-colors hover:text-zinc-950"
                  >
                    GitHub
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.linkedin.com/in/mukesh-singh-36b025326"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate transition-colors hover:text-zinc-950"
                  >
                    LinkedIn
                  </a>
                </li>
                <li>
                  <a
                    href="https://discord.gg/7zS3fSrg"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate transition-colors hover:text-zinc-950"
                  >
                    Discord
                  </a>
                </li>
                <li>
                  <a
                    href="https://x.com/codings_expert"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate transition-colors hover:text-zinc-950"
                  >
                    X
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-white/55 pt-5 text-[11px] text-zinc-600 sm:flex-row">
          <p>Copyright © 2026 VeriLabel. All rights reserved.</p>
          <p>Quality-Gated AI Data Labelling</p>
        </div>
      </div>
    </footer>
  );
}
