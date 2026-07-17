"use client";

/**
 * The workspace's audit log: who did what, when, from where. This is the raw
 * append-only record from Postgres (immutability enforced by database
 * triggers), rendered newest-first with the same filter-and-export manners
 * as the demo's activity view — the CSV is exactly what the filters show.
 */

import { DownloadIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { KIND_LABEL } from "@/components/ledger-table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { auditLogCsv } from "@/lib/analysis";
import type { AuditEvent, AuditKind } from "@/lib/ledger";

const CONTROL_CLASS =
  "h-8 rounded-md border bg-transparent px-2 text-sm shadow-xs outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50";

/** "Jul 16, 2026, 9:41 AM ET" — audit instants on the ET wall clock. */
function formatInstant(iso: string): string {
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso))} ET`;
}

export function WorkspaceActivity({
  events,
  orgName,
}: {
  /** The full audit log, oldest-first as stored. */
  events: readonly AuditEvent[];
  orgName: string;
}) {
  const [kind, setKind] = useState<AuditKind | "">("");
  const [actor, setActor] = useState("");

  const actors = useMemo(
    () => [...new Set(events.map((event) => event.actor))],
    [events],
  );
  const kinds = useMemo(
    () => [...new Set(events.map((event) => event.kind))],
    [events],
  );
  const filtered = useMemo(() => {
    const newestFirst = [...events].reverse();
    return newestFirst.filter(
      (event) =>
        (kind === "" || event.kind === kind) &&
        (actor === "" || event.actor === actor),
    );
  }, [events, kind, actor]);

  function exportCsv(): void {
    // Export in stored (ascending seq) order — a compliance file reads forward.
    const ascending = [...filtered].reverse();
    const blob = new Blob([auditLogCsv(ascending)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `idle-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-label="Filter the audit log"
        className="flex flex-wrap items-center gap-2"
      >
        <select
          aria-label="Filter by event type"
          data-testid="audit-filter-kind"
          className={CONTROL_CLASS}
          value={kind}
          onChange={(event) => setKind(event.target.value as AuditKind | "")}
        >
          <option value="">All types</option>
          {kinds.map((value) => (
            <option key={value} value={value}>
              {KIND_LABEL[value]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by actor"
          data-testid="audit-filter-actor"
          className={CONTROL_CLASS}
          value={actor}
          onChange={(event) => setActor(event.target.value)}
        >
          <option value="">All actors</option>
          {actors.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground" data-testid="audit-count">
          {filtered.length === events.length
            ? `${events.length} events`
            : `${filtered.length} of ${events.length} events`}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          data-testid="audit-export-csv"
        >
          <DownloadIcon data-icon="inline-start" /> Export CSV
        </Button>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="audit-table">
            <caption className="sr-only">
              Append-only audit log for {orgName}
            </caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="h-9 px-4 font-medium">
                  When
                </th>
                <th scope="col" className="h-9 px-3 font-medium">
                  Who
                </th>
                <th scope="col" className="h-9 px-3 font-medium">
                  Event
                </th>
                <th scope="col" className="h-9 px-3 font-medium">
                  From
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((event) => (
                <tr
                  key={event.seq}
                  className="border-b border-border/50 last:border-b-0"
                >
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground tabular-nums">
                    {formatInstant(event.timestamp)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">{event.actor}</td>
                  <td className="px-3 py-2.5">
                    <span className="text-xs text-muted-foreground">
                      {KIND_LABEL[event.kind]}
                    </span>
                    <span className="mx-1.5 text-border">·</span>
                    {event.description}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                    {event.source ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-xs text-muted-foreground">
        This log is append-only — events are written once and can never be
        edited or deleted, enforced by the database itself.
      </p>
    </div>
  );
}
