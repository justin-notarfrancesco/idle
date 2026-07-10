"use client";

/**
 * Light/dark toggle. The initial theme is applied before hydration by the
 * inline script in the root layout (localStorage `idle-theme`, falling back
 * to the system preference); this button flips the class and persists the
 * choice. Current state is read straight off <html> via a MutationObserver,
 * so anything that changes the class keeps the icon honest.
 */

import { MoonIcon, SunIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

function isDark(): boolean {
  return document.documentElement.classList.contains("dark");
}

export function ThemeToggle() {
  // Server snapshot says "light"; the pre-hydration script has already set
  // the real class, so the first client render corrects the icon at most.
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  function toggle() {
    const next = !isDark();
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("idle-theme", next ? "dark" : "light");
    } catch {
      // Persistence is best-effort; the toggle itself already applied.
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      data-testid="theme-toggle"
      onClick={toggle}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}
