"use client";

/**
 * Company switcher for the top bar. The demo has exactly one company, but the
 * affordance — avatar mark, chevron, a menu with a disabled "Add company" —
 * is what sells the multi-entity product this pretends to be.
 */

import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function CompanyMark({ className }: { className?: string }) {
  return (
    <span
      className={`flex size-5 shrink-0 items-center justify-center rounded bg-primary text-[10px] font-semibold text-primary-foreground ${className ?? ""}`}
      aria-hidden="true"
    >
      M
    </span>
  );
}

export function CompanySwitcher() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="company-switcher"
        className="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring/50"
      >
        <CompanyMark />
        <span className="max-w-40 truncate">Meridian Robotics</span>
        <ChevronsUpDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {/* GroupLabel requires an enclosing Group in Base UI — without one
            the menu throws MenuGroupContext-is-missing on open. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel>Companies</DropdownMenuLabel>
          <DropdownMenuItem className="justify-between">
            <span className="flex items-center gap-2">
              <CompanyMark />
              Meridian Robotics
            </span>
            <CheckIcon className="size-4" />
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled>
          <PlusIcon className="size-4" />
          Add company
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
