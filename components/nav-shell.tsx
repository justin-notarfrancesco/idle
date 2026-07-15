"use client";

/**
 * The generic application frame: left sidebar navigation, a top bar, and a
 * mobile drawer. Both the Meridian demo (`AppShell`) and the authenticated
 * workspace (`WorkspaceShell`) compose this — the difference between them is
 * entirely the slots they pass in (brand target, nav items, top-bar content,
 * sidebar footer), never the layout mechanics.
 */

import { MenuIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { ComponentType } from "react";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

/**
 * Longest matching prefix wins, on path boundaries — so `/app` stays active
 * only on `/app` itself while `/app/treasury` claims its own nested routes.
 * A plain `startsWith` would light up `/app` on every workspace page.
 */
function activeHref(pathname: string, nav: readonly NavItem[]): string | null {
  let best: string | null = null;
  for (const { href } of nav) {
    const matches = pathname === href || pathname.startsWith(`${href}/`);
    if (matches && (best === null || href.length > best.length)) {
      best = href;
    }
  }
  return best;
}

function NavList({
  nav,
  active,
  onNavigate,
}: {
  nav: readonly NavItem[];
  active: string | null;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
      {nav.map(({ href, label, icon: Icon }) => {
        const isActive = href === active;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
              "outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              isActive
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
            )}
          >
            <Icon className={cn("size-4", isActive && "text-chart-1")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="flex h-14 items-center gap-2 rounded-lg px-6 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <span className="text-[15px] font-semibold tracking-tight">idle</span>
      <span className="mt-1.5 size-1.5 rounded-full bg-chart-1" aria-hidden="true" />
    </Link>
  );
}

export function NavShell({
  brandHref,
  nav,
  sidebarFooter,
  topBarStart,
  topBarEnd,
  banner,
  belowHeader,
  children,
}: {
  brandHref: string;
  nav: readonly NavItem[];
  /** Muted note pinned to the bottom of the sidebar. */
  sidebarFooter?: React.ReactNode;
  /** Top-bar content after the mobile menu button (e.g. a switcher). */
  topBarStart?: React.ReactNode;
  /** Right-aligned top-bar content (badges, toggles, user menu). */
  topBarEnd?: React.ReactNode;
  /** Degraded-mode strip rendered under the top bar (e.g. snapshot mode). */
  banner?: React.ReactNode;
  /** Rendered directly under the banner (e.g. a first-run tour). */
  belowHeader?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const active = activeHref(pathname, nav);
  // The drawer remembers which route it was opened on, so navigating closes
  // it by derivation — no effect needed.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const menuOpen = openedAt === pathname;
  const setMenuOpen = (open: boolean) => setOpenedAt(open ? pathname : null);

  return (
    <div className="flex min-h-dvh w-full">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r bg-sidebar md:flex">
        <Brand href={brandHref} />
        <NavList nav={nav} active={active} />
        {sidebarFooter !== undefined && (
          <div className="mt-auto px-6 pb-5 text-xs text-muted-foreground">
            {sidebarFooter}
          </div>
        )}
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
          {topBarStart}
          <div className="ml-auto flex items-center gap-2">{topBarEnd}</div>
        </header>

        {banner}
        {belowHeader}

        {menuOpen && (
          <div className="fixed inset-0 top-14 z-10 md:hidden">
            <div
              className="absolute inset-0 bg-background/60 backdrop-blur-xs"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute inset-y-0 left-0 w-64 border-r bg-sidebar pt-4">
              <NavList
                nav={nav}
                active={active}
                onNavigate={() => setMenuOpen(false)}
              />
            </div>
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
