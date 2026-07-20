import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ET_INSTANT = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const ET_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", // ISO dates are calendar dates; render them as-is
  month: "short",
  day: "numeric",
});

/** "2026-07-09T20:02:11Z" → "Jul 9, 4:02 PM ET"; "2026-07-09" → "Jul 9". */
export function formatAsOf(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return ET_DATE.format(new Date(`${value}T00:00:00Z`));
  }
  return `${ET_INSTANT.format(new Date(value))} ET`;
}

export interface AsOfProps {
  /** ISO instant or ISO `YYYY-MM-DD` date. */
  value: string;
  /** Tooltip body explaining where the data comes from and how it's cached. */
  source: ReactNode;
  /** Label before the timestamp; defaults to "as of". */
  prefix?: string;
  /** Quiet background-refresh indicator — a small pulse, never a spinner. */
  refreshing?: boolean;
  className?: string;
}

/**
 * Data-freshness stamp: "as of Jul 9, 4:02 PM ET", with the provenance story
 * one hover away. Every number sourced from cached market data should sit
 * near one of these.
 */
export function AsOf({ value, source, prefix = "as of", refreshing, className }: AsOfProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              "inline-flex cursor-default items-center gap-1.5 text-xs text-muted-foreground",
              className,
            )}
          />
        }
      >
        {refreshing && (
          <span
            aria-label="Refreshing"
            className="size-1.5 animate-pulse rounded-full bg-chart-1"
          />
        )}
        <span className="underline decoration-border decoration-dotted underline-offset-4 text-nowrap">
          {prefix} {formatAsOf(value)}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{source}</TooltipContent>
    </Tooltip>
  );
}
