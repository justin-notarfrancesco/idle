"use client";

/**
 * Virtualized journal view for the Activity page. Rows are windowed by hand —
 * fixed 44px row height, absolute positioning inside a full-height body, an
 * overscan margin above and below the viewport — so a multi-thousand-entry
 * ledger scrolls at 60fps without a dependency.
 *
 * Amount color follows money direction and nothing else: inflows are green
 * with an explicit +, outflows stay in the regular ink with a minus, internal
 * moves are muted (they don't change total cash).
 */

import { useEffect, useRef, useState } from "react";
import { MoneyText } from "@/components/money-text";
import {
  ACCOUNTS,
  INTERNAL_ACCOUNT_IDS,
  type InternalAccountId,
  type JournalEntry,
} from "@/lib/ledger";
import { cn } from "@/lib/utils";

export interface LedgerRow {
  readonly id: string;
  /** ISO `YYYY-MM-DD` posting date. */
  readonly date: string;
  readonly description: string;
  /** "Operating Checking", or "Operating → Money Market" for internal moves. */
  readonly account: string;
  readonly direction: "in" | "out" | "internal";
  /** Always positive; `direction` carries the sign. */
  readonly amountCents: bigint;
}

/**
 * Collapse a balanced journal entry into the one line a person expects to
 * read: the net effect on Meridian's real accounts. Entries touching a single
 * internal account are money in/out; entries touching two are internal moves
 * shown source → destination (for a T-bill redemption the destination side —
 * face value into Operating — is the honest headline number).
 */
export function toLedgerRows(entries: readonly JournalEntry[]): LedgerRow[] {
  const rows: LedgerRow[] = [];
  for (const entry of entries) {
    const nets = new Map<InternalAccountId, bigint>();
    for (const line of entry.lines) {
      const id = line.accountId as InternalAccountId;
      if (!(INTERNAL_ACCOUNT_IDS as readonly string[]).includes(id)) continue;
      const sign = line.direction === "debit" ? 1n : -1n;
      nets.set(id, (nets.get(id) ?? 0n) + sign * line.amountCents);
    }
    const touched = [...nets.entries()].filter(([, net]) => net !== 0n);
    if (touched.length === 0) continue;

    if (touched.length === 1) {
      const [id, net] = touched[0];
      rows.push({
        id: entry.id,
        date: entry.date,
        description: entry.description,
        account: ACCOUNTS[id].displayName,
        direction: net > 0n ? "in" : "out",
        amountCents: net > 0n ? net : -net,
      });
    } else {
      const from = touched.find(([, net]) => net < 0n);
      const to = touched.find(([, net]) => net > 0n);
      if (from === undefined || to === undefined) continue;
      rows.push({
        id: entry.id,
        date: entry.date,
        description: entry.description,
        account: `${ACCOUNTS[from[0]].displayName} → ${ACCOUNTS[to[0]].displayName}`,
        direction: "internal",
        amountCents: to[1],
      });
    }
  }
  // Newest first — the activity feed reads backwards.
  return rows.reverse();
}

const ROW_HEIGHT = 44;
const OVERSCAN = 10;

const ROW_GRID =
  "grid grid-cols-[4.5rem_minmax(0,1fr)_7.5rem] md:grid-cols-[5rem_minmax(0,1fr)_14rem_8.5rem] items-center gap-x-3 px-4";

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

function Amount({ row }: { row: LedgerRow }) {
  if (row.direction === "in") {
    return <MoneyText cents={row.amountCents} signed />;
  }
  if (row.direction === "out") {
    return <MoneyText cents={-row.amountCents} />;
  }
  return <MoneyText cents={row.amountCents} className="text-muted-foreground" />;
}

export function LedgerTable({
  rows,
  className,
}: {
  rows: readonly LedgerRow[];
  className?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);

  useEffect(() => {
    const el = scrollerRef.current;
    if (el === null) return;
    const observer = new ResizeObserver(() => setViewport(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(
    rows.length,
    Math.ceil((scrollTop + viewport) / ROW_HEIGHT) + OVERSCAN,
  );

  return (
    <div
      ref={scrollerRef}
      role="table"
      aria-label="Ledger activity"
      aria-rowcount={rows.length + 1}
      data-testid="ledger-table"
      className={cn("overflow-y-auto overscroll-contain", className)}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <div role="rowgroup" className="sticky top-0 z-10">
        <div
          role="row"
          aria-rowindex={1}
          className={cn(
            ROW_GRID,
            "h-9 border-b bg-card text-xs font-medium text-muted-foreground",
          )}
        >
          <div role="columnheader">Date</div>
          <div role="columnheader">Description</div>
          <div role="columnheader" className="max-md:hidden">
            Account
          </div>
          <div role="columnheader" className="text-right">
            Amount
          </div>
        </div>
      </div>
      <div
        role="rowgroup"
        className="relative"
        style={{ height: rows.length * ROW_HEIGHT }}
      >
        {rows.slice(first, last).map((row, i) => (
          <div
            key={row.id}
            role="row"
            aria-rowindex={first + i + 2}
            className={cn(ROW_GRID, "absolute inset-x-0 border-b border-border/50")}
            style={{ top: (first + i) * ROW_HEIGHT, height: ROW_HEIGHT }}
          >
            <div role="cell" className="text-xs text-muted-foreground">
              {DATE_FORMAT.format(new Date(`${row.date}T00:00:00Z`))}
            </div>
            <div role="cell" className="min-w-0">
              <div className="truncate text-[13px]">{row.description}</div>
              <div className="truncate text-xs text-muted-foreground md:hidden">
                {row.account}
              </div>
            </div>
            <div
              role="cell"
              className="truncate text-xs text-muted-foreground max-md:hidden"
            >
              {row.account}
            </div>
            <div role="cell" className="text-right text-[13px]">
              <Amount row={row} />
            </div>
          </div>
        ))}
      </div>
      {rows.length === 0 && (
        <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
          No activity yet
        </div>
      )}
    </div>
  );
}
