"use client";
import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Light/dark switch. The choice lives in the `theme` cookie, which the root
 * layout reads, so it carries across the workspace, the console, onboarding and
 * account pages. Use it anywhere; there is only one.
 */
export function ThemeToggle({ className, row }: { className?: string; row?: boolean }) {
  const [dark, setDark] = React.useState<boolean | null>(null);
  React.useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const toggle = () => {
    const next = !dark;
    document.documentElement.dataset.theme = next ? "dark" : "light";
    document.cookie = `theme=${next ? "dark" : "light"};path=/;max-age=31536000;samesite=lax`;
    setDark(next);
  };
  if (row) {
    return (
      <button onClick={toggle} className={cn("flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-sm text-text-muted transition-colors hover:bg-surface-hover hover:text-text", className)}>
        {dark ? <Sun className="size-4" strokeWidth={1.75} /> : <Moon className="size-4" strokeWidth={1.75} />} {dark ? "Light theme" : "Dark theme"}
      </button>
    );
  }
  return (
    <button data-tour="theme" onClick={toggle} className={cn("rounded-md p-2 text-text-muted hover:bg-surface-hover", className)} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title={dark ? "Light theme" : "Dark theme"}>
      {dark ? <Sun className="size-[18px]" strokeWidth={1.75} /> : <Moon className="size-[18px]" strokeWidth={1.75} />}
    </button>
  );
}
