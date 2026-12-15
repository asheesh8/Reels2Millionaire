"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarDays, Clapperboard, Film, Home, Music, Inbox, KeyRound, LogOut, MoreHorizontal, Search, Users, Workflow, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Avatar } from "@/components/ui/avatar";
import { useStudio } from "@/lib/studio/store";

type NavItem = { href: string; label: string; icon: LucideIcon; dock?: boolean };
const NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: Home, dock: true },
  { href: "/queue", label: "Review queue", icon: Inbox, dock: true },
  { href: "/clips", label: "Clips", icon: Film, dock: true },
  { href: "/editor", label: "Editor", icon: Music },
  { href: "/team", label: "Team", icon: Users, dock: true },
  { href: "/pipeline", label: "Pipeline", icon: Workflow },
  { href: "/schedule", label: "Schedule", icon: CalendarDays },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/channels", label: "Channels", icon: Clapperboard },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { state } = useStudio();
  const [more, setMore] = React.useState(false);
  const inReview = state.videos.filter((v) => v.status === "review").length;
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const current = NAV.find((n) => active(n.href));

  const link = (n: NavItem) => {
    const on = active(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={on ? "page" : undefined}
        className={cn(
          "group relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors",
          on ? "bg-control-active font-medium text-text" : "text-text-muted hover:bg-surface-hover hover:text-text",
        )}
      >
        {on ? <span className="absolute -left-2 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent shadow-[0_0_12px_var(--accent-9)]" /> : null}
        <n.icon className={cn("size-4 shrink-0 transition-transform duration-300 group-hover:scale-110", on && "text-accent")} strokeWidth={1.75} />
        <span className="flex-1 truncate">{n.label}</span>
        {n.href === "/queue" && inReview ? <span className="tnum rounded-full bg-accent px-1.5 text-[11px] font-semibold text-on-accent">{inReview}</span> : null}
      </Link>
    );
  };

  return (
    <div className="flex min-h-dvh md:gap-3 md:p-3">
      <aside className="glass sticky top-3 hidden h-[calc(100dvh-24px)] w-[var(--sidebar-w)] shrink-0 flex-col rounded-xl md:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-dashed border-border px-4">
          <span className="grid size-7 place-items-center rounded-md bg-accent text-[13px] font-bold text-on-accent shadow-[0_0_14px_var(--accent-9)]">S</span>
          <span className="truncate text-sm font-semibold">Faceless Studio</span>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3 pt-3" aria-label="Studio">
          <div className="px-2.5 pb-1 pt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-text-faint">Main navigation</div>
          {NAV.map(link)}
          <div className="mt-auto px-2.5 pb-1 pt-6 font-mono text-[10px] uppercase tracking-[0.1em] text-text-faint">Studio</div>
          <ThemeToggle row />
          <AccountLinks />
        </nav>
        <div className="p-3 pt-0">
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-control px-2.5 py-2">
            <Avatar name="Ashish" size={30} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium leading-tight">Ashish</div>
              <div className="truncate text-[11px] text-text-faint">Owner · {state.channels.length ? `${state.channels.length} channel${state.channels.length > 1 ? "s" : ""}` : "no channels yet"}</div>
            </div>
          </div>
          <div className="px-1 pt-2.5 text-[11px] text-text-faint">Built on the Arkitech design system</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass sticky top-0 z-30 flex h-[var(--topbar-h)] items-center gap-3 border-x-0 border-t-0 px-4 md:top-3 md:rounded-xl md:border">
          <div className="flex items-center gap-2 md:hidden">
            <span className="grid size-6 place-items-center rounded-md bg-accent text-[11px] font-bold text-on-accent">S</span>
            <span className="text-sm font-semibold">Studio</span>
          </div>
          <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-xs text-text-muted md:flex">
            <span>Studio</span>
            <span className="text-text-faint">/</span>
            <span className="font-medium text-text">{current?.label ?? "Overview"}</span>
          </nav>
          <div className="hidden min-w-0 flex-1 justify-center md:flex">
            <div className="flex w-full max-w-md items-center gap-2 rounded-md border border-input bg-control px-3 py-1.5 text-sm text-text-faint">
              <Search className="size-4" /> Search videos, channels, stories…
            </div>
          </div>
          <WorkerPill />
          <ThemeToggle className="hidden md:block" />
        </header>
        <main className="stagger mx-auto w-full max-w-[1240px] flex-1 px-4 pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+28px)] pt-5 md:px-1 md:pb-10 md:pt-6">{children}</main>
      </div>

      <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+10px)] md:hidden" aria-label="Primary">
        <div className="glass pointer-events-auto flex items-center gap-1 rounded-full p-1.5">
          {NAV.filter((n) => n.dock).map((n) => {
            const on = active(n.href);
            return (
              <Link key={n.href} href={n.href} aria-label={n.label} aria-current={on ? "page" : undefined} className={cn("relative flex size-11 items-center justify-center rounded-full transition-colors", on ? "bg-accent text-on-accent shadow-[0_0_16px_var(--accent-9)]" : "text-text-muted")}>
                <n.icon className="size-5" strokeWidth={on ? 2 : 1.7} />
                {n.href === "/queue" && inReview && !on ? <span className="absolute right-2 top-2 size-2 rounded-full bg-accent ring-2 ring-bg" /> : null}
              </Link>
            );
          })}
          <button onClick={() => setMore(true)} aria-label="More" className="flex size-11 items-center justify-center rounded-full bg-control text-text-muted">
            <MoreHorizontal className="size-5" strokeWidth={1.7} />
          </button>
        </div>
      </nav>
      {more ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal>
          <button aria-label="Close" className="fade-in absolute inset-0 bg-neutral-12/30" onClick={() => setMore(false)} />
          <div className="rise-in glass absolute inset-x-0 bottom-0 rounded-t-xl p-2 pb-[calc(env(safe-area-inset-bottom)+8px)] shadow-lg">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-text-faint">More</span>
              <button onClick={() => setMore(false)} aria-label="Close" className="rounded-md p-2 text-text-muted"><X className="size-4" /></button>
            </div>
            <div className="grid gap-0.5" onClick={() => setMore(false)}>
              {NAV.filter((n) => !n.dock).map(link)}
              <ThemeToggle row />
              <AccountLinks />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AccountLinks() {
  const row = "flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-sm text-text-muted transition-colors hover:bg-surface-hover hover:text-text";
  return (
    <>
      <Link href="/setup/password" className={row}><KeyRound className="size-4" strokeWidth={1.75} /> Change password</Link>
      <form action="/auth/signout" method="post">
        <button className={row}><LogOut className="size-4" strokeWidth={1.75} /> Sign out</button>
      </form>
    </>
  );
}

/** Whether the Mac's sync app has checked in during the last 2 minutes. */
function WorkerPill() {
  const { state } = useStudio();
  const seen = state.worker?.lastSeen ? Date.now() - Date.parse(state.worker.lastSeen) < 120_000 : false;
  return (
    <Link href="/team" className={cn("ml-auto hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex md:ml-0", seen ? "bg-success-subtle text-success" : "bg-control text-text-muted")}>
      <span className={cn("size-1.5 rounded-full", seen ? "bg-success" : "bg-text-faint")} />
      {seen ? `Mac · ${state.worker?.detail || "online"}` : "Mac · not connected"}
    </Link>
  );
}
