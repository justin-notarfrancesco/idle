/**
 * Business-day math on the US Federal Reserve holiday calendar.
 *
 * Dates are ISO `YYYY-MM-DD` strings — a settlement date is a calendar date,
 * not an instant, so it carries no time zone. The only place a real timestamp
 * enters is `effectiveSettlementDate`, which converts the instant to
 * America/New_York wall-clock time via Intl (DST-correct by construction)
 * and then works in calendar dates.
 *
 * The holiday table is hardcoded for 2025–2027; every function throws a
 * RangeError rather than silently guessing outside that window.
 */

const MS_PER_DAY = 86_400_000;

const MIN_SUPPORTED = "2025-01-01";
const MAX_SUPPORTED = "2027-12-31";

/**
 * Federal Reserve Bank observed holidays, 2025–2027.
 * Source: https://www.federalreserve.gov/aboutthefed/k8.htm
 *
 * K.8 footnote rules: a holiday falling on a **Sunday** is observed the
 * following Monday (so Independence Day 2027 appears as July 5). A holiday
 * falling on a **Saturday** is *not* observed on a weekday — Reserve Banks
 * are open the preceding Friday — which is why Independence Day 2026,
 * Juneteenth 2027, and Christmas 2027 are absent from this table.
 */
const FEDERAL_RESERVE_HOLIDAYS: ReadonlySet<string> = new Set([
  // 2025
  "2025-01-01", // New Year's Day
  "2025-01-20", // Birthday of Martin Luther King, Jr.
  "2025-02-17", // Washington's Birthday
  "2025-05-26", // Memorial Day
  "2025-06-19", // Juneteenth National Independence Day
  "2025-07-04", // Independence Day
  "2025-09-01", // Labor Day
  "2025-10-13", // Columbus Day
  "2025-11-11", // Veterans Day
  "2025-11-27", // Thanksgiving Day
  "2025-12-25", // Christmas Day
  // 2026
  "2026-01-01", // New Year's Day
  "2026-01-19", // Birthday of Martin Luther King, Jr.
  "2026-02-16", // Washington's Birthday
  "2026-05-25", // Memorial Day
  "2026-06-19", // Juneteenth National Independence Day
  //            Independence Day falls on Saturday, July 4 — not observed
  "2026-09-07", // Labor Day
  "2026-10-12", // Columbus Day
  "2026-11-11", // Veterans Day
  "2026-11-26", // Thanksgiving Day
  "2026-12-25", // Christmas Day
  // 2027
  "2027-01-01", // New Year's Day
  "2027-01-18", // Birthday of Martin Luther King, Jr.
  "2027-02-15", // Washington's Birthday
  "2027-05-31", // Memorial Day
  //            Juneteenth falls on Saturday, June 19 — not observed
  "2027-07-05", // Independence Day (July 4 falls on Sunday, observed Monday)
  "2027-09-06", // Labor Day
  "2027-10-11", // Columbus Day
  "2027-11-11", // Veterans Day
  "2027-11-25", // Thanksgiving Day
  //            Christmas falls on Saturday, December 25 — not observed
]);

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse and validate an ISO date; returns its UTC-midnight epoch millis. */
function toEpochDay(date: string): number {
  const match = ISO_DATE_RE.exec(date);
  if (!match) {
    throw new SyntaxError(`Expected an ISO YYYY-MM-DD date, got ${JSON.stringify(date)}`);
  }
  const [, year, month, day] = match;
  const ms = Date.UTC(Number(year), Number(month) - 1, Number(day));
  // Date.UTC silently rolls over out-of-range components ("2025-02-30" →
  // March 2); round-trip to reject impossible calendar dates.
  if (fromEpochDay(ms) !== date) {
    throw new RangeError(`No such calendar date: ${date}`);
  }
  if (date < MIN_SUPPORTED || date > MAX_SUPPORTED) {
    throw new RangeError(
      `${date} is outside the supported holiday calendar (${MIN_SUPPORTED} to ${MAX_SUPPORTED})`,
    );
  }
  return ms;
}

function fromEpochDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** True when the date is a Federal Reserve observed holiday. */
export function isFederalReserveHoliday(date: string): boolean {
  toEpochDay(date); // validate format and supported range
  return FEDERAL_RESERVE_HOLIDAYS.has(date);
}

/** True when the date is a weekday and not a Federal Reserve holiday. */
export function isBusinessDay(date: string): boolean {
  const dayOfWeek = new Date(toEpochDay(date)).getUTCDay();
  if (dayOfWeek === 0 || dayOfWeek === 6) return false;
  return !FEDERAL_RESERVE_HOLIDAYS.has(date);
}

function stepBusinessDay(date: string, direction: 1 | -1): string {
  let ms = toEpochDay(date);
  for (;;) {
    ms += direction * MS_PER_DAY;
    const candidate = fromEpochDay(ms);
    if (candidate < MIN_SUPPORTED || candidate > MAX_SUPPORTED) {
      throw new RangeError(
        `Walked past the supported holiday calendar (${MIN_SUPPORTED} to ${MAX_SUPPORTED}) looking for a business day ${direction === 1 ? "after" : "before"} ${date}`,
      );
    }
    if (isBusinessDay(candidate)) return candidate;
  }
}

/** First business day strictly after `date`. */
export function nextBusinessDay(date: string): string {
  return stepBusinessDay(date, 1);
}

/** Last business day strictly before `date`. */
export function previousBusinessDay(date: string): string {
  return stepBusinessDay(date, -1);
}

const CUTOFF_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Wall-clock date and time of an instant in America/New_York. Delegating to
 * Intl means EST/EDT selection — including the transition days themselves —
 * follows the IANA time zone database rather than a hardcoded offset.
 */
function easternWallClock(instant: Date): { date: string; minutesOfDay: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutesOfDay: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/**
 * Effective settlement date for an instruction received at `instant`, given
 * a same-day cutoff expressed as Eastern Time (`"17:00"` by default).
 *
 * Rules:
 * - Strictly before the cutoff on a business day (ET) → settles same day.
 * - At or after the cutoff → next business day.
 * - On a weekend or holiday (ET) → next business day regardless of time.
 *
 * The comparison happens in ET wall-clock time, so a 5:00 PM ET cutoff means
 * 21:00 UTC in winter (EST) and 20:00 UTC in summer (EDT) automatically.
 */
export function effectiveSettlementDate(instant: Date, cutoffET = "17:00"): string {
  if (Number.isNaN(instant.getTime())) {
    throw new TypeError("Invalid Date instant");
  }
  const cutoff = CUTOFF_RE.exec(cutoffET);
  if (!cutoff) {
    throw new SyntaxError(`Cutoff must be 24-hour "HH:MM", got ${JSON.stringify(cutoffET)}`);
  }
  const cutoffMinutes = Number(cutoff[1]) * 60 + Number(cutoff[2]);
  const { date, minutesOfDay } = easternWallClock(instant);
  if (isBusinessDay(date) && minutesOfDay < cutoffMinutes) {
    return date;
  }
  return nextBusinessDay(date);
}
