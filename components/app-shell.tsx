"use client";

/**
 * The application frame: left sidebar navigation, top bar with the company
 * switcher, demo badge, and theme toggle. On mobile the sidebar becomes a
 * drawer behind a menu button; the top bar persists.
 */

import {
  ArrowLeftRightIcon,
  LandmarkIcon,
  LayoutGridIcon,
  ListIcon,
  MenuIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CompanySwitcher } from "@/components/company-switcher";
import { DemoBadge } from "@/components/demo-badge";
import { DemoTour } from "@/components/demo-tour";
import { SiteFooter } from "@/components/site-footer";
import { PersonaSwitcher } from "@/components/persona-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGridIcon },
  { href: "/treasury", label: "Treasury", icon: LandmarkIcon },
  { href: "/transfers", label: "Transfers", icon: ArrowLeftRightIcon },
  { href: "/activity", label: "Activity", icon: ListIcon },
] as const;

function isActive(pathname: string, href: string): boolean {
  return pathname.startsWith(href);
}

function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
              "outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              active
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
            )}
          >
            <Icon className={cn("size-4", active && "text-chart-1")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link
      href="/"
      className="flex h-14 items-center gap-2 rounded-lg px-6 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <span className="text-[15px] font-semibold tracking-tight">idle</span>
      <span className="mt-1.5 size-1.5 rounded-full bg-chart-1" aria-hidden="true" />
    </Link>
  );
}

export function AppShell({
  children,
  banner,
}: {
  children: React.ReactNode;
  /** Degraded-mode strip rendered under the top bar (e.g. snapshot mode). */
  banner?: React.ReactNode;
}) {
  const pathname = usePathname();
  // The drawer remembers which route it was opened on, so navigating closes
  // it by derivation — no effect needed.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const menuOpen = openedAt === pathname;
  const setMenuOpen = (open: boolean) => setOpenedAt(open ? pathname : null);

  return (
    <div className="flex min-h-dvh w-full">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r bg-sidebar md:flex">
        <Brand />
        <NavList pathname={pathname} />
        <div className="mt-auto px-6 pb-5 text-xs text-muted-foreground">
          Simulated environment
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 md:px-6">
          <Button
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <XIcon /> : <MenuIcon />}
          </Button>
          <CompanySwitcher />
          <div className="ml-auto flex items-center gap-2">
            <DemoBadge />
            <PersonaSwitcher />
            <ThemeToggle />
          </div>
        </header>

        {banner}
        <DemoTour />

        {menuOpen && (
          <div className="fixed inset-0 top-14 z-10 md:hidden">
            <div
              className="absolute inset-0 bg-background/60 backdrop-blur-xs"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute inset-y-0 left-0 w-64 border-r bg-sidebar pt-4">
              <NavList pathname={pathname} onNavigate={() => setMenuOpen(false)} />
            </div>
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
