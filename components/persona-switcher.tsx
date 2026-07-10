"use client";

/**
 * Persona switcher for the top bar: act as the Controller or the CFO. This
 * is the demo's substitute for real auth, and it is what makes the
 * dual-approval rule demonstrable — submit a large transfer as one persona,
 * then switch to the other to approve it.
 */

import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PERSONAS, usePersona, usePersonaStore } from "@/components/personas";
import { cn } from "@/lib/utils";

function Avatar({ initials, className }: { initials: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full bg-chart-1/15 text-[9px] font-semibold text-chart-1",
        className,
      )}
    >
      {initials}
    </span>
  );
}

export function PersonaSwitcher() {
  const persona = usePersona();
  const setPersona = usePersonaStore((state) => state.setPersona);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="persona-switcher"
        aria-label={`Acting as ${persona.name}, ${persona.role}`}
        className="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring/50"
      >
        <Avatar initials={persona.initials} />
        <span className="max-w-32 truncate max-sm:hidden">
          {persona.name.split(" ")[0]}
          <span className="text-muted-foreground"> · {persona.role}</span>
        </span>
        <ChevronsUpDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Act as</DropdownMenuLabel>
          {PERSONAS.map((p) => (
            <DropdownMenuItem
              key={p.id}
              data-testid={`persona-${p.id}`}
              className="justify-between"
              onClick={() => setPersona(p.id)}
            >
              <span className="flex items-center gap-2">
                <Avatar initials={p.initials} />
                <span className="flex flex-col">
                  <span>{p.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.role} · {p.email}
                  </span>
                </span>
              </span>
              {p.id === persona.id && <CheckIcon className="size-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          Transfers above $100k need a second approver — the submitter can
          never approve their own.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
