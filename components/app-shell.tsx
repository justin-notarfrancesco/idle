"use client";

/**
 * The demo application frame. It is the {@link NavShell} dressed in the
 * Meridian sandbox's chrome: the company switcher, the demo badge and its
 * time controls, the persona switcher (demo-only — never shown in a real
 * user's workspace), and the first-run tour. The layout mechanics all live in
 * NavShell; this file only supplies the demo's slots.
 */

import {
  ArrowLeftRightIcon,
  LandmarkIcon,
  LayoutGridIcon,
  ListIcon,
} from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { CompanySwitcher } from "@/components/company-switcher";
import { DemoBadge } from "@/components/demo-badge";
import { DemoTour } from "@/components/demo-tour";
import { NavShell, type NavItem } from "@/components/nav-shell";
import { PersonaSwitcher } from "@/components/persona-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import type { SeedRates } from "@/lib/ledger";

const NAV: readonly NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGridIcon },
  { href: "/treasury", label: "Treasury", icon: LandmarkIcon },
  { href: "/transfers", label: "Transfers", icon: ArrowLeftRightIcon },
  { href: "/activity", label: "Activity", icon: ListIcon },
];

export function AppShell({
  children,
  banner,
  rates,
}: {
  children: React.ReactNode;
  /** Degraded-mode strip rendered under the top bar (e.g. snapshot mode). */
  banner?: React.ReactNode;
  /** Live rates for the badge's time controls — advancing time prices the
   * skipped days' activity from the same bundle the pages seed with. */
  rates: SeedRates;
}) {
  return (
    <NavShell
      brandHref="/"
      nav={NAV}
      sidebarFooter="Simulated environment"
      topBarStart={<CompanySwitcher />}
      topBarEnd={
        <>
          <DemoBadge rates={rates} />
          <PersonaSwitcher />
          <ThemeToggle />
          <AuthNav variant="compact" />
        </>
      }
      banner={banner}
      belowHeader={<DemoTour />}
    >
      {children}
    </NavShell>
  );
}
