/**
 * The Activity feed's data layer: the full audit trail joined to the records
 * it references, plus filtering and CSV export — all pure functions, so the
 * page is a thin render over what's here.
 *
 * A row is an audit event, not a journal entry: the trail is the superset
 * (every entry has a `journal_entry` event; transfer transitions and the
 * seed marker have no entry at all). Joining happens once, at build time,
 * so filters and the table never chase references.
 */

import { formatCents } from "@/lib/money";
import { easternDate } from "@/lib/ledger/calendar";
import {
  ACCOUNTS,
  INTERNAL_ACCOUNT_IDS,
  type AuditEvent,
  type AuditKind,
  type InternalAccountId,
  type JournalEntry,
  type Transfer,
} from "@/lib/ledger";

/** How a row's amount reads: money in, money out, or an internal move. */
export type ActivityDirection = "in" | "out" | "internal";

export interface ActivityRow {
  /** Audit sequence number — the row's identity and stable sort key. */
  readonly seq: number;
  /** ISO instant of the event. */
  readonly timestamp: string;
  /** ET calendar date of the event — what date filters compare against. */
  readonly date: string;
  readonly actor: string;
  readonly kind: AuditKind;
  readonly description: string;
  /** The journal entry this event posted, when kind is `journal_entry`. */
  readonly entry?: JournalEntry;
  /** The transfer this event transitioned, when kind is `transfer_transition`. */
  readonly transfer?: Transfer;
  /** Internal accounts the event touched — what account filters match. */
  readonly accountIds: readonly InternalAccountId[];
  /** Net headline amount, always positive; absent when nothing moved. */
  readonly amountCents?: bigint;
  readonly direction?: ActivityDirection;
}

/**
 * Collapse a balanced entry into its headline: the net effect on Meridian's
 * real accounts. One account touched = money in/out; two = an internal move
 * (the destination side is the honest number — for a T-bill redemption
 * that's face value arriving in Operating).
 */
function netEffect(entry: JournalEntry): {
  accountIds: InternalAccountId[];
  amountCents?: bigint;
  direction?: ActivityDirection;
} {
  const nets = new Map<InternalAccountId, bigint>();
  for (const line of entry.lines) {
    const id = line.accountId as InternalAccountId;
    if (!(INTERNAL_ACCOUNT_IDS as readonly string[]).includes(id)) continue;
    const sign = line.direction === "debit" ? 1n : -1n;
    nets.set(id, (nets.get(id) ?? 0n) + sign * line.amountCents);
  }
  const accountIds = [...nets.keys()];
  const touched = [...nets.entries()].filter(([, net]) => net !== 0n);
  if (touched.length === 1) {
    const [, net] = touched[0];
    return {
      accountIds,
      amountCents: net > 0n ? net : -net,
      direction: net > 0n ? "in" : "out",
    };
  }
  const to = touched.find(([, net]) => net > 0n);
  if (touched.length >= 2 && to !== undefined) {
    return { accountIds, amountCents: to[1], direction: "internal" };
  }
  return { accountIds };
}

/**
 * Join the audit log to the entries and transfers it references, newest
 * first by event timestamp (log seq breaks ties). Events referencing
 * records that no longer resolve still appear — an audit trail that
 * silently drops lines isn't one.
 */
export function buildActivityRows(state: {
  readonly auditLog: readonly AuditEvent[];
  readonly entries: readonly JournalEntry[];
  readonly transfers: Readonly<Record<string, Transfer>>;
}): ActivityRow[] {
  const entriesById = new Map(state.entries.map((entry) => [entry.id, entry]));
  const rows: ActivityRow[] = [];
  for (const event of state.auditLog) {
    const base = {
      seq: event.seq,
      timestamp: event.timestamp,
      date: easternDate(new Date(event.timestamp)),
      actor: event.actor,
      kind: event.kind,
      description: event.description,
    };
    if (event.kind === "journal_entry" && event.refId !== undefined) {
      const entry = entriesById.get(event.refId);
      if (entry !== undefined) {
        // Filters compare the posting date, which the books already chose.
        rows.push({ ...base, date: entry.date, entry, ...netEffect(entry) });
        continue;
      }
    }
    if (event.kind === "transfer_transition" && event.refId !== undefined) {
      const transfer = state.transfers[event.refId];
      if (transfer !== undefined) {
        rows.push({
          ...base,
          transfer,
          accountIds: [transfer.fromAccountId, transfer.toAccountId],
        });
        continue;
      }
    }
    rows.push({ ...base, accountIds: [] });
  }
  // Newest first by when it happened, not when it was recorded: a catch-up
  // appends what came due while away *after* the days' activity, so log
  // order can run a Sep 7 maturity above an Oct 5 bill. Timestamps are all
  // `toISOString()` UTC, so string order is time order; seq breaks ties.
  return rows.sort(
    (a, b) => b.timestamp.localeCompare(a.timestamp) || b.seq - a.seq,
  );
}

// ---------------------------------------------------------------------------
// Filtering

export interface ActivityFilter {
  readonly account?: InternalAccountId;
  readonly actor?: string;
  readonly kind?: AuditKind;
  /** Inclusive ISO date bounds against the row's ET date. */
  readonly from?: string;
  readonly to?: string;
  /** A journal entry or transfer id — the cross-link filter. A transfer id
   *  also matches the entries its settlement posted. */
  readonly ref?: string;
}

/** True when the filter selects nothing — the whole trail shows. */
export function isEmptyFilter(filter: ActivityFilter): boolean {
  return (
    filter.account === undefined &&
    filter.actor === undefined &&
    filter.kind === undefined &&
    filter.from === undefined &&
    filter.to === undefined &&
    filter.ref === undefined
  );
}

function matchesRef(row: ActivityRow, ref: string): boolean {
  if (row.entry?.id === ref || row.transfer?.id === ref) return true;
  // A transfer's settlement entry (`je:tr:N:settle`) belongs to its story.
  if (row.entry !== undefined && row.entry.id.startsWith(`je:${ref}:`)) return true;
  return false;
}

export function filterActivity(
  rows: readonly ActivityRow[],
  filter: ActivityFilter,
): ActivityRow[] {
  return rows.filter((row) => {
    if (filter.account !== undefined && !row.accountIds.includes(filter.account)) {
      return false;
    }
    if (filter.actor !== undefined && row.actor !== filter.actor) return false;
    if (filter.kind !== undefined && row.kind !== filter.kind) return false;
    if (filter.from !== undefined && row.date < filter.from) return false;
    if (filter.to !== undefined && row.date > filter.to) return false;
    if (filter.ref !== undefined && !matchesRef(row, filter.ref)) return false;
    return true;
  });
}

/** Distinct actors in appearance order — the actor filter's options. */
export function activityActors(rows: readonly ActivityRow[]): string[] {
  const seen = new Set<string>();
  for (const row of rows) seen.add(row.actor);
  return [...seen];
}

// ---------------------------------------------------------------------------
// CSV export

/** RFC 4180: quote when needed, double embedded quotes. */
function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** "$1,234.56" → "1234.56" — ops people feed CSVs to tools, not eyes. */
function csvAmount(cents: bigint): string {
  return formatCents(cents).replaceAll(/[$,]/g, "");
}

export const ACTIVITY_CSV_HEADER =
  "seq,timestamp,date,actor,type,description,ref,account,entry_direction,amount_usd";

/**
 * The filtered trail as CSV, one line per journal line so every export
 * balances: for each entry event, debits and credits appear with their
 * account and direction; non-entry events export as a single line with the
 * amount columns empty. The caller decides what "filtered" means — this
 * function just serializes what it's given.
 */
export const AUDIT_LOG_CSV_HEADER =
  "seq,timestamp,actor,type,description,ref,source";

/**
 * A raw audit log as CSV — the workspace activity export. One line per
 * event, exactly the append-only record: who (`actor`), what (`type`,
 * `description`, `ref`), when (`timestamp`), from where (`source`). Unlike
 * {@link activityCsv} it never joins to entries — the workspace exports the
 * compliance record itself, not the demo's enriched feed.
 */
export function auditLogCsv(events: readonly AuditEvent[]): string {
  const lines: string[] = [AUDIT_LOG_CSV_HEADER];
  for (const event of events) {
    lines.push(
      [
        String(event.seq),
        event.timestamp,
        csvField(event.actor),
        event.kind,
        csvField(event.description),
        event.refId ?? "",
        csvField(event.source ?? ""),
      ].join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function activityCsv(rows: readonly ActivityRow[]): string {
  const lines: string[] = [ACTIVITY_CSV_HEADER];
  for (const row of rows) {
    const base = [
      String(row.seq),
      row.timestamp,
      row.date,
      csvField(row.actor),
      row.kind,
      csvField(row.description),
      row.entry?.id ?? row.transfer?.id ?? "",
    ];
    if (row.entry !== undefined) {
      for (const line of row.entry.lines) {
        lines.push(
          [
            ...base,
            csvField(ACCOUNTS[line.accountId].displayName),
            line.direction,
            csvAmount(line.amountCents),
          ].join(","),
        );
      }
    } else {
      lines.push([...base, "", "", ""].join(","));
    }
  }
  return `${lines.join("\r\n")}\r\n`;
}
