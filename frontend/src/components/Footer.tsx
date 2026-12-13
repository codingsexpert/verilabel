import Link from "next/link";
import { Download, Mail, ShieldCheck } from "lucide-react";

/**
 * Update these URLs with your actual social / platform links.
 */
export const SOCIAL_LINKS = [
  {
    name: "GitHub",
    href: "https://github.com/codingsexpert/verilabel",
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
    name: "X",
    href: "https://x.com",
    external: true,
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    name: "LinkedIn",
    href: "https://linkedin.com",
    external: true,
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
      </svg>
    ),
  },
  {
    name: "YouTube",
    href: "https://youtube.com",
    external: true,
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    ),
  },
  {
    name: "Email",
    href: "mailto:hello@verilabel.ai",
    external: false,
    icon: <Mail className="h-4 w-4" aria-hidden="true" />,
  },
];

export function Footer() {
  return (
    <footer className="border-t border-zinc-200/90 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          {/* Brand & Social Icons */}
          <div className="md:col-span-6">
            <Link
              href="/"
              className="font-brand inline-flex items-center gap-2 text-[17px] text-zinc-950"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-950 text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              </span>
              VeriLabel
            </Link>
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-zinc-600">
              Quality-gated AI data labelling. Hidden gold benchmarks verify
              every batch before billing — zero charge on failed quality.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              {SOCIAL_LINKS.map((item) => (
                <a
                  key={item.name}
                  href={item.href}
                  target={item.external ? "_blank" : undefined}
                  rel={item.external ? "noopener noreferrer" : undefined}
                  aria-label={item.name}
                  title={item.name}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 transition-colors duration-150 hover:border-zinc-300 hover:bg-zinc-950 hover:text-white"
                >
                  {item.icon}
                </a>
              ))}
            </div>
          </div>

          {/* Product Links */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Platform
            </h3>
            <ul className="mt-3 space-y-2 text-[13px]">
              <li>
                <Link
                  href="/"
                  className="text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  Overview
                </Link>
              </li>
              <li>
                <Link
                  href="/client"
                  className="text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  Client Portal
                </Link>
              </li>
              <li>
                <Link
                  href="/workbench"
                  className="text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  Team Workbench
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  Sign in
                </Link>
              </li>
            </ul>
          </div>

          {/* Resources */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Resources
            </h3>
            <ul className="mt-3 space-y-2 text-[13px]">
              <li>
                <a
                  href="/VeriLabel_Hackathon_Deck.pptx"
                  download="VeriLabel_Hackathon_Deck.pptx"
                  className="inline-flex items-center gap-1.5 text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  <Download className="h-3.5 w-3.5 text-zinc-400" />
                  Pitch Deck (.pptx)
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/codingsexpert/verilabel"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  GitHub Repository
                </a>
              </li>
              <li>
                <a
                  href="/api/health"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  API Status
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-zinc-100 pt-6 text-xs text-zinc-500 sm:flex-row">
          <p>© 2026 VeriLabel. All rights reserved.</p>
          <p>Quality-gated AI data labelling · Built with FastAPI &amp; Next.js</p>
        </div>
      </div>
    </footer>
  );
}
