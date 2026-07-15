"use client";

/**
 * The authenticated workspace frame. Same {@link NavShell} the demo uses, but
 * dressed for a real signed-in user: their own (currently empty) sections, an
 * honest "Early access" marker instead of the demo badge, the theme toggle,
 * and Clerk's user menu. None of the demo-only chrome appears here — no
 * persona switcher, no demo clock, no Meridian company switcher.
 */

import {
  ArrowLeftRightIcon,
  LandmarkIcon,
  LayoutGridIcon,
  ListIcon,
} from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import { NavShell, type NavItem } from "@/components/nav-shell";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV: readonly NavItem[] = [
  { href: "/app", label: "Overview", icon: LayoutGridIcon },
  { href: "/app/treasury", label: "Treasury", icon: LandmarkIcon },
  { href: "/app/transfers", label: "Transfers", icon: ArrowLeftRightIcon },
  { href: "/app/activity", label: "Activity", icon: ListIcon },
];

function WorkspaceName() {
  return (
    <span className="flex h-8 items-center gap-2 px-2 text-sm font-medium">
      <span
        className="flex size-5 shrink-0 items-center justify-center rounded bg-primary text-[10px] font-semibold text-primary-foreground"
        aria-hidden="true"
      >
        I
      </span>
      <span className="max-w-40 truncate">Your workspace</span>
    </span>
  );
}

function EarlyAccessBadge() {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 text-xs text-muted-foreground">
      <span aria-hidden className="size-1.5 rounded-full bg-chart-1" />
      <span className="max-sm:hidden">Early access</span>
    </span>
  );
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  return (
    <NavShell
      brandHref="/app"
      nav={NAV}
      sidebarFooter="Early access"
      topBarStart={<WorkspaceName />}
      topBarEnd={
        <>
          <EarlyAccessBadge />
          <ThemeToggle />
          <UserButton />
        </>
      }
    >
      {children}
    </NavShell>
  );
}
