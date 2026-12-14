"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const THEME_EVENT = "verilabel-theme-change";

function subscribe(callback: () => void) {
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getSnapshot() {
  return document.documentElement.classList.contains("dark");
}

function getServerSnapshot() {
  return false;
}

export function ThemeToggle() {
  const isDark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function toggleTheme() {
    const next = !isDark;
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.style.colorScheme = next ? "dark" : "light";
    try {
      localStorage.setItem("verilabel-theme", next ? "dark" : "light");
    } catch {
      // Ignore storage errors in private browsing
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className="group inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-950/10 bg-white/90 text-zinc-700 shadow-2xs transition-colors hover:bg-white hover:text-zinc-950 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
    >
      {isDark ? (
        <Sun className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-45" />
      ) : (
        <Moon className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-rotate-12" />
      )}
    </button>
  );
}
