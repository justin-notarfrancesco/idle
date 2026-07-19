"use client";

/**
 * Company switcher for the top bar — one presentational menu
 * ({@link CompanySwitcherMenu}), two owners:
 *
 * - The Meridian sandbox renders {@link CompanySwitcher}: exactly one sample
 *   company and a disabled "Add company" — the affordance sells the
 *   multi-entity product without pretending the demo has real orgs.
 * - The signed-in workspace renders `OrgSwitcher` (org-switcher.tsx), which
 *   feeds this same menu the user's real organizations.
 */

import { useAuth } from "@clerk/nextjs";
import { ArrowLeftIcon, CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function CompanyMark({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      // The `!` on the letter color: highlighted dropdown items force
      // `**:text-accent-foreground` onto every descendant, and in both themes
      // accent-foreground is within a hair of this mark's bg-primary — the
      // letter would paint itself into its own square on hover.
      className={`flex size-5 shrink-0 items-center justify-center rounded bg-primary text-[10px] font-semibold text-primary-foreground! ${className ?? ""}`}
      aria-hidden="true"
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

export interface CompanyOption {
  readonly id: string;
  readonly name: string;
}

/**
 * The shared menu. `footer` is the trailing action item(s) — the demo passes
 * a disabled "Add company", the workspace passes a live "Create organization".
 */
export function CompanySwitcherMenu({
  companies,
  activeId,
  onSelect,
  footer,
}: {
  companies: readonly CompanyOption[];
  activeId: string;
  onSelect?: (id: string) => void;
  footer?: React.ReactNode;
}) {
  const active = companies.find((company) => company.id === activeId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="company-switcher"
        className="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring/50"
      >
        <CompanyMark name={active?.name ?? "?"} />
        <span className="max-w-40 truncate">{active?.name ?? "Select company"}</span>
        <ChevronsUpDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {/* GroupLabel requires an enclosing Group in Base UI — without one
            the menu throws MenuGroupContext-is-missing on open. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel>Companies</DropdownMenuLabel>
          {companies.map((company) => (
            <DropdownMenuItem
              key={company.id}
              className="justify-between"
              onClick={() => onSelect?.(company.id)}
            >
              <span className="flex items-center gap-2">
                <CompanyMark name={company.name} />
                <span className="max-w-36 truncate">{company.name}</span>
              </span>
              {company.id === activeId && <CheckIcon className="size-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {footer !== undefined && (
          <>
            <DropdownMenuSeparator />
            {footer}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const MERIDIAN: CompanyOption = { id: "meridian", name: "Meridian Robotics" };

/**
 * The sandbox's switcher: the one sample company, adding disabled. For a
 * signed-in visitor the menu also offers the way back to their real
 * workspace — the switcher is where "which company am I looking at?" lives,
 * so it is also where people look for the exit. Auth state is read
 * client-side (same pattern as AuthNav) so the demo stays static.
 */
export function CompanySwitcher() {
  const { isLoaded, isSignedIn } = useAuth();
  return (
    <CompanySwitcherMenu
      companies={[MERIDIAN]}
      activeId={MERIDIAN.id}
      footer={
        <>
          {isLoaded && isSignedIn && (
            <DropdownMenuItem
              data-testid="demo-exit-workspace"
              render={<Link href="/app" />}
            >
              <ArrowLeftIcon className="size-4" />
              Back to your workspace
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled>
            <PlusIcon className="size-4" />
            Add company
          </DropdownMenuItem>
        </>
      }
    />
  );
}
