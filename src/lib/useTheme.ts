"use client";

import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "musicsync-theme";

/** Light/dark switch. The saved choice is applied before first paint by a script in layout.tsx. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    const t = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    setTheme(t);
  }, []);

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      const root = document.documentElement;
      root.classList.add("theme-fade");
      root.dataset.theme = next;
      root.style.colorScheme = next;
      setTimeout(() => root.classList.remove("theme-fade"), 450);
      try {
        localStorage.setItem(KEY, next);
      } catch {
        /* storage unavailable */
      }
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "light" ? "#eceef3" : "#000000");
      return next;
    });
  }, []);

  return { theme, toggle };
}
