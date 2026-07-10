import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MoneyText } from "@/components/money-text";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  /** Usually a <MoneyText>; any node works. */
  value: ReactNode;
  /** Signed change, colored by direction, e.g. `{ cents: 12300n, vs: "last 30 days" }`. */
  delta?: { cents: bigint; vs: string };
  /** Secondary line under the value (e.g. "3 open positions"). */
  hint?: ReactNode;
  /**
   * Where this number's explanation lives (e.g. the filtered activity view).
   * A stretched link makes the whole card clickable without wrapping the
   * content in an anchor.
   */
  href?: string;
  className?: string;
}

/**
 * One number with a name — the dashboard's workhorse. Fixed internal
 * structure so a grid of these always lines up, and so the skeleton below
 * can promise the exact same layout.
 */
export function StatCard({ label, value, delta, hint, href, className }: StatCardProps) {
  return (
    <Card
      size="sm"
      className={cn(
        "gap-1 px-3",
        href !== undefined &&
          "relative transition-colors focus-within:ring-2 focus-within:ring-ring/50 hover:bg-muted/40",
        className,
      )}
    >
      <div className="text-[13px] text-muted-foreground">
        {href === undefined ? (
          label
        ) : (
          <Link href={href} className="outline-none after:absolute after:inset-0">
            {label}
          </Link>
        )}
      </div>
      <div className="text-lg/6 font-medium">{value}</div>
      <div className="flex h-4 items-baseline gap-1.5 text-xs text-muted-foreground">
        {delta && (
          <>
            <MoneyText cents={delta.cents} compact signed />
            <span>vs {delta.vs}</span>
          </>
        )}
        {!delta && hint}
      </div>
    </Card>
  );
}

/** Skeleton with the exact bone structure of StatCard — no layout shift. */
export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <Card size="sm" className={cn("gap-1 px-3", className)}>
      <div className="flex h-[19.5px] items-center">
        <Skeleton className="h-3 w-24" />
      </div>
      <div className="flex h-6 items-center">
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="flex h-4 items-center">
        <Skeleton className="h-2.5 w-32" />
      </div>
    </Card>
  );
}
