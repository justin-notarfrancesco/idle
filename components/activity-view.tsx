"use client";

import { LedgerTable, toLedgerRows } from "@/components/ledger-table";
import { useLedger } from "@/components/use-ledger";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { SeedRates } from "@/lib/ledger";
import { useMemo } from "react";

/**
 * Activity page body: every journal entry, newest first, in the virtualized
 * table. The skeleton mirrors the table's header + row rhythm exactly.
 */
export function ActivityView({ rates }: { rates: SeedRates }) {
  const { state, ready } = useLedger(rates);
  const rows = useMemo(
    () => (ready ? toLedgerRows(state.entries) : []),
    [ready, state.entries],
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <header className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold tracking-tight">Activity</h1>
        <span className="text-xs text-muted-foreground" data-testid="activity-count">
          {ready ? `${rows.length} entries` : " "}
        </span>
      </header>
      {/* Viewport-fixed height (topbar + page chrome ≈ 11rem) so the table
          scrolls internally and the row windowing actually windows. */}
      <Card className="h-[calc(100dvh-11rem)] min-h-96 gap-0 overflow-hidden py-0">
        {ready ? (
          <LedgerTable rows={rows} className="h-full" />
        ) : (
          <div className="h-full">
            <div className="flex h-9 items-center border-b px-4">
              <Skeleton className="h-3 w-full max-w-md" />
            </div>
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="flex h-11 items-center border-b border-border/50 px-4">
                <Skeleton className="h-3.5 w-full" />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
