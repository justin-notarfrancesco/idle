/**
 * Freshness policy: how old each published value may be before the app stops
 * calling it live. A successful request proves only that an upstream answered,
 * not that its data is current, so this judges every value by its own
 * observation date.
 *
 * Pure and client-safe: the browser re-runs it against its own clock, because
 * a statically served page can be far older than the bundle inside it claims.
 */

import {
  BILL_TERMS,
  type BillTerm,
  type RateKey,
  type RatesBundle,
  type RatesData,
  type RatesSource,
} from "./types";

/**
 * Maximum age in calendar days, per publication schedule. Each limit is the
 * longest normal gap between publications (weekends and holidays included)
 * plus a few days for a late post, and is always shorter than two cycles.
 *
 * - Daily series: Thursday's observation can be the newest until Tuesday
 *   evening around a Monday holiday (5 days).
 * - Weekly mortgage survey and weekly bill auctions: 7 days, 8 when a holiday
 *   moves one of the two dates.
 * - 52-week bill: auctioned every 4 weeks (28 days), plus holiday shifts.
 */
export const DAILY_LIMIT_DAYS = 7;
export const WEEKLY_LIMIT_DAYS = 10;
export const FOUR_WEEKLY_LIMIT_DAYS = 35;

/** Longest a cached bundle may be served before it must be rebuilt. */
export const MAX_BUNDLE_AGE_MS = 86_400_000;

export function billFreshnessLimitDays(term: BillTerm): number {
  return term === "52-week" ? FOUR_WEEKLY_LIMIT_DAYS : WEEKLY_LIMIT_DAYS;
}

const ET_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar date in New York, where every one of these is published. */
function easternToday(now: Date): string {
  const parts = Object.fromEntries(ET_PARTS.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** True when an observation dated `asOf` is older than `limitDays` at `now`. */
export function isOlderThan(asOf: string, limitDays: number, now: Date): boolean {
  const ageDays = (Date.parse(easternToday(now)) - Date.parse(asOf)) / 86_400_000;
  return ageDays > limitDays;
}

export function isBillStale(term: BillTerm, asOf: string, now: Date): boolean {
  return isOlderThan(asOf, billFreshnessLimitDays(term), now);
}

/** Every value in the bundle that is past its limit at `now`. */
export function staleRates(data: RatesData, now: Date): RateKey[] {
  const dated: [RateKey, string, number][] = [
    ["sofr", data.policy.sofr.asOf, DAILY_LIMIT_DAYS],
    ["effectiveFedFunds", data.policy.effectiveFedFunds.asOf, DAILY_LIMIT_DAYS],
    ["threeMonth", data.bills.threeMonth.asOf, DAILY_LIMIT_DAYS],
    ["sixMonth", data.bills.sixMonth.asOf, DAILY_LIMIT_DAYS],
    ["mortgage30Year", data.mortgage30Year.asOf, WEEKLY_LIMIT_DAYS],
    ["yieldCurve", data.yieldCurve.asOf, DAILY_LIMIT_DAYS],
    ...data.auctions.map((a): [RateKey, string, number] => [
      a.term,
      a.asOf,
      billFreshnessLimitDays(a.term),
    ]),
  ];
  return dated.filter(([, asOf, limit]) => isOlderThan(asOf, limit, now)).map(([key]) => key);
}

const RATE_KEY_COUNT = 6 + BILL_TERMS.length;

/**
 * Aggregate label. `"live"` requires every value to be both fetched from
 * upstream and within its limit.
 */
export function describeSource(
  fallbacks: readonly RateKey[],
  stale: readonly RateKey[],
): RatesSource {
  if (fallbacks.length === RATE_KEY_COUNT) return "snapshot";
  const notCurrent = new Set([...fallbacks, ...stale]).size;
  if (notCurrent === 0) return "live";
  return notCurrent === RATE_KEY_COUNT ? "stale" : "mixed";
}

/** Re-judge a (possibly cached) bundle at `now`. The numbers are untouched. */
export function reassessBundle(bundle: RatesBundle, now: Date): RatesBundle {
  const stale = staleRates(bundle, now);
  return { ...bundle, stale, source: describeSource(bundle.fallbacks, stale) };
}

/** True when a cache handed back a bundle older than it should ever serve. */
export function isBundleExpired(bundle: RatesBundle, now: Date): boolean {
  return now.getTime() - Date.parse(bundle.assembledAt) > MAX_BUNDLE_AGE_MS;
}
