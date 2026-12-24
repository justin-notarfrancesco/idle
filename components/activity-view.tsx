"use client";

/**
 * Activity page body: the full audit trail in the virtualized table, with
 * filters (account, actor, type, date range, and a ref for cross-links) and
 * a CSV export of exactly what the filters show.
 *
 * Filter state lives in the URL and nowhere else: the toolbar writes
 * `history.replaceState`, `useSearchParams` reads it back, and every other
 * surface links here with plain query strings (`/activity?account=treasury`,
 * `/activity?ref=tr:7`) — so a filtered view is always a shareable address,
 * and "clickable balance" costs one <Link>.
 */

import { DownloadIcon, XIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { KIND_LABEL, LedgerTable } from "@/components/ledger-table";
import { LedgerRecoveryCard } from "@/components/ledger-recovery";
import { personaByEmail } from "@/components/personas";
import { useLedger } from "@/components/use-ledger";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSeedRates } from "@/components/rates-provider";
import {
  activityActors,
  activityCsv,
  buildActivityRows,
  filterActivity,
  isEmptyFilter,
  type ActivityFilter,
} from "@/lib/analysis";
import {
  ACCOUNTS,
  INTERNAL_ACCOUNT_IDS,
  isInternalAccountId,
  type AuditKind,
} from "@/lib/ledger";

const KINDS: readonly AuditKind[] = ["journal_entry", "transfer_transition", "demo"];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Query string → validated filter; garbage params read as "no filter". */
export function parseActivityFilter(params: URLSearchParams): ActivityFilter {
  const account = params.get("account");
  const kind = params.get("kind");
  const from = params.get("from");
  const to = params.get("to");
  return {
    ...(account !== null && isInternalAccountId(account) && { account }),
    ...(params.get("actor") !== null && { actor: params.get("actor")! }),
    ...(kind !== null && (KINDS as readonly string[]).includes(kind) && {
      kind: kind as AuditKind,
    }),
    ...(from !== null && ISO_DATE.test(from) && { from }),
    ...(to !== null && ISO_DATE.test(to) && { to }),
    ...(params.get("ref") !== null && { ref: params.get("ref")! }),
  };
}

function serializeFilter(filter: ActivityFilter): string {
  const params = new URLSearchParams();
  if (filter.account !== undefined) params.set("account", filter.account);
  if (filter.actor !== undefined) params.set("actor", filter.actor);
  if (filter.kind !== undefined) params.set("kind", filter.kind);
  if (filter.from !== undefined) params.set("from", filter.from);
  if (filter.to !== undefined) params.set("to", filter.to);
  if (filter.ref !== undefined) params.set("ref", filter.ref);
  return params.toString();
}

const CONTROL_CLASS =
  "h-8 rounded-md border bg-transparent px-2 text-sm shadow-xs outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50";

export function ActivityView() {
  const rates = useSeedRates();
  const { state, ready, health, recover } = useLedger(rates);
  const searchParams = useSearchParams();
  const filter = useMemo(() => parseActivityFilter(searchParams), [searchParams]);

  const rows = useMemo(
    () => (ready ? buildActivityRows(state) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rows depend on exactly these slices
    [ready, state.auditLog, state.entries, state.transfers],
  );
  const actors = useMemo(() => activityActors(rows), [rows]);
  const filtered = useMemo(() => filterActivity(rows, filter), [rows, filter]);

  /** Write the next filter into the URL; useSearchParams reads it back. */
  function apply(patch: Partial<Record<keyof ActivityFilter, string>>): void {
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries({ ...filter, ...patch })) {
      if (value !== undefined && value !== "") next[key] = value;
    }
    const qs = serializeFilter(next as ActivityFilter);
    window.history.replaceState(null, "", qs === "" ? "/activity" : `/activity?${qs}`);
  }

  function exportCsv(): void {
    const blob = new Blob([activityCsv(filtered)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `idle-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (health === "corrupt") {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-6 md:px-6 md:py-8">
        <LedgerRecoveryCard onReset={recover} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Activity</h1>
        <span className="text-xs text-muted-foreground" data-testid="activity-count">
          {ready
            ? isEmptyFilter(filter)
              ? `${rows.length} events`
              : `${filtered.length} of ${rows.length} events`
            : " "}
        </span>
      </header>

      <div
        role="group"
        aria-label="Filter activity"
        className="flex flex-wrap items-center gap-2"
      >
        <select
          aria-label="Filter by account"
          data-testid="filter-account"
          className={CONTROL_CLASS}
          value={filter.account ?? ""}
          onChange={(event) => apply({ account: event.target.value })}
        >
          <option value="">All accounts</option>
          {INTERNAL_ACCOUNT_IDS.map((id) => (
            <option key={id} value={id}>
              {ACCOUNTS[id].displayName}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by actor"
          data-testid="filter-actor"
          className={CONTROL_CLASS}
          value={filter.actor ?? ""}
          onChange={(event) => apply({ actor: event.target.value })}
        >
          <option value="">All actors</option>
          {actors.map((actor) => (
            <option key={actor} value={actor}>
              {personaByEmail(actor)?.name ?? actor}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by event type"
          data-testid="filter-kind"
          className={CONTROL_CLASS}
          value={filter.kind ?? ""}
          onChange={(event) => apply({ kind: event.target.value })}
        >
          <option value="">All types</option>
          {KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABEL[kind]}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1.5">
          <label htmlFor="activity-from" className="text-xs text-muted-foreground">
            from
          </label>
          <input
            id="activity-from"
            type="date"
            data-testid="filter-from"
            className={CONTROL_CLASS}
            value={filter.from ?? ""}
            onChange={(event) => apply({ from: event.target.value })}
          />
          <label htmlFor="activity-to" className="text-xs text-muted-foreground">
            to
          </label>
          <input
            id="activity-to"
            type="date"
            data-testid="filter-to"
            className={CONTROL_CLASS}
            value={filter.to ?? ""}
            onChange={(event) => apply({ to: event.target.value })}
          />
        </div>
        {filter.ref !== undefined && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => apply({ ref: "" })}
            data-testid="filter-ref"
            aria-label={`Stop filtering by reference ${filter.ref}`}
          >
            ref: {filter.ref} <XIcon data-icon="inline-end" />
          </Button>
        )}
        {!isEmptyFilter(filter) && (
          <Button
            variant="ghost"
            size="sm"
            data-testid="filter-clear"
            onClick={() =>
              window.history.replaceState(null, "", "/activity")
            }
          >
            Clear filters
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={exportCsv}
          disabled={!ready || filtered.length === 0}
          data-testid="export-csv"
        >
          <DownloadIcon data-icon="inline-start" /> Export CSV
        </Button>
      </div>

      {/* Viewport-fixed height (topbar + page chrome ≈ 14rem with the filter
          bar) so the table scrolls internally and the windowing windows. */}
      <Card className="h-[calc(100dvh-14rem)] min-h-96 gap-0 overflow-hidden py-0">
        {ready ? (
          <LedgerTable rows={filtered} className="h-full" />
        ) : (
          <ActivityTableSkeleton />
        )}
      </Card>
    </div>
  );
}

/** Mirrors the table's header + row rhythm exactly — no layout shift. */
export function ActivityTableSkeleton() {
  return (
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
  );
}
