"use client";

import { useEffect, useState } from "react";

const PHRASES = [
  "before Stripe bills a cent.",
  "with hidden Gold traps.",
  "at $0.00 on bad batches.",
];

export function AnimatedHeroHeadline() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % PHRASES.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <h1 className="mt-4 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-[46px] sm:leading-[1.08]">
      <span className="block">Verify AI labels</span>
      <span className="relative mt-1 inline-grid min-h-[2.2em] items-start sm:min-h-[2.2em]">
        {PHRASES.map((phrase, i) => {
          const active = i === index;
          return (
            <span
              key={phrase}
              aria-hidden={!active}
              className={`col-start-1 row-start-1 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                active
                  ? "translate-y-0 opacity-100 blur-0"
                  : "pointer-events-none -translate-y-3 opacity-0 blur-[6px]"
              }`}
            >
              <span className="animate-text-shimmer">{phrase}</span>
            </span>
          );
        })}
      </span>
    </h1>
  );
}
