"use client";

/**
 * The authenticated workspace frame. Same {@link NavShell} the demo uses, but
 * dressed for a real signed-in user: their organizations in the company
 * switcher (real ones — the demo's Meridian switcher never appears here), an
 * honest "fictional company" marker instead of the demo badge, the theme toggle,
 * and Clerk's user menu. None of the demo-only chrome appears here — no
 * persona switcher, no demo clock.
 */

import {
  ArrowLeftRightIcon,
  LandmarkIcon,
  LayoutGridIcon,
  ListIcon,
  UsersIcon,
} from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import type { CompanyOption } from "@/components/company-switcher";
import { NavShell, type NavItem } from "@/components/nav-shell";
import { OrgSwitcher } from "@/components/org-switcher";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV: readonly NavItem[] = [
  { href: "/app", label: "Overview", icon: LayoutGridIcon },
  { href: "/app/treasury", label: "Treasury", icon: LandmarkIcon },
  { href: "/app/transfers", label: "Transfers", icon: ArrowLeftRightIcon },
  { href: "/app/activity", label: "Activity", icon: ListIcon },
  { href: "/app/organization", label: "Organization", icon: UsersIcon },
];

/** What the top bar shows before the user has any organization. */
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

function FictionBadge() {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 text-xs text-muted-foreground">
      <span aria-hidden className="size-1.5 rounded-full bg-chart-1" />
      <span className="max-sm:hidden">Demo by a fictional company</span>
    </span>
  );
}

export function WorkspaceShell({
  orgs,
  activeOrgId,
  children,
}: {
  /** The signed-in user's organizations; empty before they create/join one. */
  orgs: readonly CompanyOption[];
  activeOrgId: string | null;
  children: React.ReactNode;
}) {
  return (
    <NavShell
      brandHref="/app"
      nav={NAV}
      sidebarFooter="Fictional company"
      topBarStart={
        activeOrgId !== null ? (
          <OrgSwitcher orgs={orgs} activeOrgId={activeOrgId} />
        ) : (
          <WorkspaceName />
        )
      }
      topBarEnd={
        <>
          <FictionBadge />
          <ThemeToggle />
          <UserButton />
        </>
      }
    >
      {children}
    </NavShell>
  );
}
