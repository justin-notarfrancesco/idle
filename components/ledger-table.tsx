"use client";

/**
 * Virtualized audit-trail table for the Activity page. Rows are windowed by
 * hand — collapsed rows are a fixed 44px, expanded rows add a deterministic
 * detail height, and a prefix-sum offset table keeps the windowing exact —
 * so a multi-thousand-event trail scrolls at 60fps without a dependency.
 *
 * Every row expands: journal-entry events show the balanced entry lines
 * (debits left, credits right — the books, not a summary), transfer events
 * show the transfer and link to its queue view. Detail heights are computed
 * from content the same way the CSS sizes it, so estimates never drift from
 * reality and the scrollbar never jumps.
 *
 * Amount color follows money direction and nothing else: inflows are green
 * with an explicit +, outflows stay in the regular ink with a minus, internal
 * moves are muted (they don't change total cash).
 */

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { MoneyText } from "@/components/money-text";
import { personaByEmail } from "@/components/personas";
import type { ActivityRow } from "@/lib/analysis";
import { ACCOUNTS, type AuditKind } from "@/lib/ledger";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 44;
const OVERSCAN = 10;

// Detail panel sizing — must mirror the fixed line heights in the JSX below.
const DETAIL_PAD = 24; // p-3 top + bottom
const DETAIL_CAPTION = 20; // h-5 caption line
const DETAIL_LINE = 24; // h-6 journal line / text row
const DETAIL_LINK = 24; // h-6 cross-link line

export const KIND_LABEL: Record<AuditKind, string> = {
  journal_entry: "Journal entry",
  transfer_transition: "Transfer",
  demo: "Demo",
  org: "Organization",
  bank: "Bank connection",
};

/** The transfer a settlement entry belongs to (`je:tr:7:settle` → `tr:7`). */
function entryTransferId(entryId: string): string | null {
  const match = /^je:(tr:\d+):/.exec(entryId);
  return match === null ? null : match[1];
}

function detailHeight(row: ActivityRow): number {
  if (row.entry !== undefined) {
    const link = entryTransferId(row.entry.id) !== null ? DETAIL_LINK : 0;
    return (
      DETAIL_PAD + DETAIL_CAPTION + row.entry.lines.length * DETAIL_LINE + link
    );
  }
  if (row.transfer !== undefined) {
    return DETAIL_PAD + DETAIL_CAPTION + 2 * DETAIL_LINE + DETAIL_LINK;
  }
  // Bare events (the seed marker): timestamp + actor caption only.
  return DETAIL_PAD + DETAIL_CAPTION + DETAIL_LINE;
}

const ROW_GRID =
  "grid grid-cols-[4.5rem_minmax(0,1fr)_7.5rem] md:grid-cols-[5rem_minmax(0,1fr)_9rem_8.5rem] items-center gap-x-3 px-4";

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

/** "Jul 8, 2026, 9:41 AM ET" — instants shown on the ET wall clock. */
// Date and time joined by hand — ICU's date-time glue varies between server
// and browser (see the note in as-of.tsx).
function formatInstant(iso: string): string {
  const instant = new Date(iso);
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(instant);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
  return `${date}, ${time} ET`;
}

/** Actor rendered as a persona name when it is one, else verbatim. */
function actorLabel(actor: string): string {
  return personaByEmail(actor)?.name ?? actor;
}

function Amount({ row }: { row: ActivityRow }) {
  if (row.amountCents === undefined) {
    return <span className="text-muted-foreground/50">—</span>;
  }
  if (row.direction === "in") {
    return <MoneyText cents={row.amountCents} signed />;
  }
  if (row.direction === "out") {
    return <MoneyText cents={-row.amountCents} />;
  }
  return <MoneyText cents={row.amountCents} className="text-muted-foreground" />;
}

/** Balanced journal lines: account, debit column, credit column. */
function EntryDetail({ row }: { row: ActivityRow }) {
  const entry = row.entry!;
  const transferId = entryTransferId(entry.id);
  return (
    <div className="flex flex-col p-3 pl-4 md:pl-[calc(5rem+0.75rem+1rem)]">
      <div className="flex h-5 items-baseline gap-2 text-xs text-muted-foreground">
        <span className="font-medium">{entry.id}</span>
        <span>posted {formatInstant(entry.postedAt)}</span>
        <span>by {actorLabel(row.actor)}</span>
      </div>
      {entry.lines.map((line, i) => (
        <div
          key={i}
          className="grid h-6 grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-center gap-x-3 text-xs tabular-nums"
        >
          <span className="truncate">{ACCOUNTS[line.accountId].displayName}</span>
          <span className="text-right">
            {line.direction === "debit" ? (
              <MoneyText cents={line.amountCents} className="text-current" />
            ) : (
              <span className="text-muted-foreground/40">—</span>
            )}
          </span>
          <span className="text-right">
            {line.direction === "credit" ? (
              <MoneyText cents={line.amountCents} className="text-current" />
            ) : (
              <span className="text-muted-foreground/40">—</span>
            )}
          </span>
        </div>
      ))}
      {transferId !== null && (
        <div className="flex h-6 items-center">
          <Link
            href={`/transfers?detail=${encodeURIComponent(transferId)}`}
            className="text-xs text-chart-1 underline-offset-2 hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            data-testid="detail-transfer-link"
          >
            View transfer {transferId} →
          </Link>
        </div>
      )}
    </div>
  );
}

function TransferDetail({ row }: { row: ActivityRow }) {
  const transfer = row.transfer!;
  return (
    <div className="flex flex-col p-3 pl-4 md:pl-[calc(5rem+0.75rem+1rem)]">
      <div className="flex h-5 items-baseline gap-2 text-xs text-muted-foreground">
        <span className="font-medium">{transfer.id}</span>
        <span>{formatInstant(row.timestamp)}</span>
        <span>by {actorLabel(row.actor)}</span>
      </div>
      <div className="flex h-6 items-center truncate text-xs">
        {ACCOUNTS[transfer.fromAccountId].displayName} →{" "}
        {ACCOUNTS[transfer.toAccountId].displayName} ·{" "}
        <MoneyText cents={transfer.amountCents} className="ml-1 text-current" />
      </div>
      <div className="flex h-6 items-center truncate text-xs text-muted-foreground">
        {transfer.memo}
      </div>
      <div className="flex h-6 items-center">
        <Link
          href={`/transfers?detail=${encodeURIComponent(transfer.id)}`}
          className="text-xs text-chart-1 underline-offset-2 hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          data-testid="detail-transfer-link"
        >
          View transfer {transfer.id} →
        </Link>
      </div>
    </div>
  );
}

function BareDetail({ row }: { row: ActivityRow }) {
  return (
    <div className="flex flex-col p-3 pl-4 md:pl-[calc(5rem+0.75rem+1rem)]">
      <div className="flex h-5 items-baseline gap-2 text-xs text-muted-foreground">
        <span>{formatInstant(row.timestamp)}</span>
        <span>by {actorLabel(row.actor)}</span>
      </div>
      <div className="flex h-6 items-center text-xs text-muted-foreground">
        {row.description}
      </div>
    </div>
  );
}

export function LedgerTable({
  rows,
  className,
}: {
  rows: readonly ActivityRow[];
  className?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    const el = scrollerRef.current;
    if (el === null) return;
    const observer = new ResizeObserver(() => setViewport(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Offset table: offsets[i] = y of row i; offsets[rows.length] = total height.
  const offsets = useMemo(() => {
    const table = new Array<number>(rows.length + 1);
    let y = 0;
    for (let i = 0; i < rows.length; i++) {
      table[i] = y;
      y += ROW_HEIGHT + (expanded.has(rows[i].seq) ? detailHeight(rows[i]) : 0);
    }
    table[rows.length] = y;
    return table;
  }, [rows, expanded]);

  // First row whose bottom edge is below the viewport top (binary search).
  let lo = 0;
  let hi = rows.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid + 1] <= scrollTop) lo = mid + 1;
    else hi = mid;
  }
  const first = Math.max(0, lo - OVERSCAN);
  let last = lo;
  while (last < rows.length && offsets[last] < scrollTop + viewport) last++;
  last = Math.min(rows.length, last + OVERSCAN);

  function toggle(seq: number): void {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(seq)) next.delete(seq);
      else next.add(seq);
      return next;
    });
  }

  return (
    <div
      ref={scrollerRef}
      role="table"
      aria-label="Audit trail"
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
          <div role="columnheader">Event</div>
          <div role="columnheader" className="max-md:hidden">
            Actor
          </div>
          <div role="columnheader" className="text-right">
            Amount
          </div>
        </div>
      </div>
      <div
        role="rowgroup"
        className="relative"
        style={{ height: offsets[rows.length] }}
      >
        {rows.slice(first, last).map((row, i) => {
          const index = first + i;
          const isOpen = expanded.has(row.seq);
          return (
            <div
              key={row.seq}
              className="absolute inset-x-0"
              style={{ top: offsets[index] }}
            >
              <div
                role="row"
                aria-rowindex={index + 2}
                aria-expanded={isOpen}
                tabIndex={0}
                data-testid="activity-row"
                onClick={(event) => {
                  // Let links inside the row navigate without toggling.
                  if ((event.target as HTMLElement).closest("a") === null) {
                    toggle(row.seq);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggle(row.seq);
                  }
                }}
                className={cn(
                  ROW_GRID,
                  "cursor-pointer border-b border-border/50 outline-none",
                  "hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
                  isOpen && "bg-muted/30",
                )}
                style={{ height: ROW_HEIGHT }}
              >
                <div role="cell" className="text-xs text-muted-foreground">
                  {DATE_FORMAT.format(new Date(`${row.date}T00:00:00Z`))}
                </div>
                <div role="cell" className="min-w-0">
                  <div className="truncate text-[13px]">{row.description}</div>
                  <div className="truncate text-xs text-muted-foreground md:hidden">
                    {actorLabel(row.actor)} · {KIND_LABEL[row.kind]}
                  </div>
                  <div className="truncate text-xs text-muted-foreground max-md:hidden">
                    {KIND_LABEL[row.kind]}
                  </div>
                </div>
                <div
                  role="cell"
                  className="truncate text-xs text-muted-foreground max-md:hidden"
                >
                  {actorLabel(row.actor)}
                </div>
                <div role="cell" className="text-right text-[13px]">
                  <Amount row={row} />
                </div>
              </div>
              {isOpen && (
                <div
                  role="row"
                  className="overflow-hidden border-b border-border/50 bg-muted/20"
                  style={{ height: detailHeight(row) }}
                  data-testid="activity-detail"
                >
                  <div role="cell">
                    {row.entry !== undefined ? (
                      <EntryDetail row={row} />
                    ) : row.transfer !== undefined ? (
                      <TransferDetail row={row} />
                    ) : (
                      <BareDetail row={row} />
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {rows.length === 0 && (
        <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
          No events match these filters
        </div>
      )}
    </div>
  );
}
