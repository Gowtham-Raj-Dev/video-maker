"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export type AppTheme = "light" | "dark";

const THEME_KEY = "videomaker.theme.v1";
const THEME_EVENT = "videomaker:theme";

export function applyTheme(next: AppTheme, persist = true) {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#000000" : "#F6F4EF");
  }
  if (persist && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent<AppTheme>(THEME_EVENT, { detail: next }));
  }
}

export function readStoredTheme(): AppTheme {
  if (typeof document !== "undefined" && document.documentElement.dataset.theme === "dark") return "dark";
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch {
      // Ignore storage read errors
    }
  }
  return "light";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<AppTheme>("light");

  useEffect(() => {
    setTheme(readStoredTheme());
    const onTheme = (e: Event) => {
      const detail = (e as CustomEvent<AppTheme>).detail;
      if (detail === "dark" || detail === "light") setTheme(detail);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY && (e.newValue === "dark" || e.newValue === "light")) {
        applyTheme(e.newValue, false);
        setTheme(e.newValue);
      }
    };
    window.addEventListener(THEME_EVENT, onTheme);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onTheme);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const pick = (next: AppTheme) => {
    setTheme(next);
    applyTheme(next, true);
  };

  return (
    <div className="theme-switch" role="group" aria-label="Color theme">
      <button
        type="button"
        aria-pressed={theme === "light"}
        onClick={() => pick("light")}
        title="Light theme (White paper)"
      >
        <Sun size={14} />
        <span className="hidden md:inline">Light</span>
      </button>
      <button
        type="button"
        aria-pressed={theme === "dark"}
        onClick={() => pick("dark")}
        title="Night theme (Pure black)"
      >
        <Moon size={14} />
        <span className="hidden md:inline">Night</span>
      </button>
    </div>
  );
}
