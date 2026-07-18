/**
 * Structured logging — one JSON object per line on stdout/stderr, which is
 * exactly what Vercel's log pipeline (Observability, log drains) indexes.
 * There is no logging vendor here on purpose: the platform already collects,
 * searches, and alerts on function logs, so the job of this module is only
 * to make every line machine-readable and PII-free (ADR-14).
 *
 * Usage: `logEvent("warn", "stripe_webhook_orphaned", { subscriptionId })`.
 * Event names are lowercase snake_case, stable, and greppable — they are the
 * query key in the log explorer. Every field is passed through the scrubber;
 * even so, don't log payloads when a code or id will do.
 */

import { scrubValue } from "./scrub";

export type LogLevel = "info" | "warn" | "error";

/** Injectable sink so tests can capture lines; defaults to console. */
export type LogSink = (level: LogLevel, line: string) => void;

const consoleSink: LogSink = (level, line) => {
  console[level](line);
};

export function formatLogLine(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> | undefined,
  now: () => Date = () => new Date(),
): string {
  return JSON.stringify({
    ts: now().toISOString(),
    level,
    event,
    ...(scrubValue(fields ?? {}) as Record<string, unknown>),
  });
}

/** Emit one structured, scrubbed log line. Never throws. */
export function logEvent(
  level: LogLevel,
  event: string,
  fields?: Record<string, unknown>,
  sink: LogSink = consoleSink,
): void {
  try {
    sink(level, formatLogLine(level, event, fields));
  } catch {
    // A log line must never take the request down with it.
  }
}
