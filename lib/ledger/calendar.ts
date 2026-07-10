/**
 * Small ISO-date helpers the ledger needs beyond lib/money/dates (which owns
 * the business-day/holiday logic — this file is pure calendar arithmetic).
 *
 * Dates are ISO `YYYY-MM-DD` strings throughout, manipulated at UTC midnight
 * so arithmetic is exact and DST-free.
 */

const MS_PER_DAY = 86_400_000;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toUtcMs(date: string): number {
  if (!ISO_DATE_RE.test(date)) {
    throw new SyntaxError(`Expected an ISO YYYY-MM-DD date, got ${JSON.stringify(date)}`);
  }
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number): string {
  return new Date(toUtcMs(date) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: string): number {
  return new Date(toUtcMs(date)).getUTCDay();
}

/** ISO calendar date of `instant` on an America/New_York wall clock. */
export function easternDate(instant: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * The instant at which an America/New_York wall clock shows `date` `hhmm`.
 *
 * Tries both possible UTC offsets (EST −05:00, EDT −04:00) and returns the
 * candidate whose ET rendering round-trips, so it is correct on either side
 * of a DST transition without hardcoding transition dates. (The 1 a.m. hour
 * that occurs twice on the fall-back night resolves to the EST reading —
 * irrelevant for the business-hours timestamps the simulation generates.)
 */
export function easternInstant(date: string, hhmm: string): Date {
  if (!ISO_DATE_RE.test(date)) {
    throw new SyntaxError(`Expected an ISO YYYY-MM-DD date, got ${JSON.stringify(date)}`);
  }
  if (!HHMM_RE.test(hhmm)) {
    throw new SyntaxError(`Expected 24-hour "HH:MM", got ${JSON.stringify(hhmm)}`);
  }
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  for (const offset of ["-05:00", "-04:00"]) {
    const candidate = new Date(`${date}T${hhmm}:00${offset}`);
    if (formatter.format(candidate).replace(", ", "T") === `${date}T${hhmm}`) {
      return candidate;
    }
  }
  // Unreachable for real ET wall-clock times: only the 2–3 a.m. spring-forward
  // gap has no valid instant, and neither offset round-trips there.
  throw new RangeError(`${date}T${hhmm} does not exist on an ET wall clock`);
}
