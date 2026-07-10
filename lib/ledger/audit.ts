/**
 * The immutable audit log.
 *
 * The log is append-only by construction: `appendAudit` returns a new frozen
 * array and assigns each event a dense sequence number, so any mutation or
 * gap is detectable. Nothing in the ledger ever edits or removes an event.
 */

import type { AuditEvent, AuditEventInput } from "./types";

/** Append `events` to `log`, assigning sequence numbers. Returns a new array. */
export function appendAudit(
  log: readonly AuditEvent[],
  events: readonly AuditEventInput[],
): readonly AuditEvent[] {
  let seq = log.length === 0 ? 0 : log[log.length - 1].seq + 1;
  const appended = events.map((event) => Object.freeze({ ...event, seq: seq++ }));
  return Object.freeze([...log, ...appended]);
}

/** Audit event for a posted journal entry. */
export function journalAudit(input: {
  readonly timestamp: string;
  readonly actor: string;
  readonly entryId: string;
  readonly description: string;
}): AuditEventInput {
  return {
    timestamp: input.timestamp,
    actor: input.actor,
    kind: "journal_entry",
    description: input.description,
    refId: input.entryId,
  };
}
