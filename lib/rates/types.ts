/**
 * Public shapes for the rates data layer.
 *
 * Rates are decimal percent strings (`"3.82"` = 3.82%) end to end, per
 * ARCHITECTURE.md §1. Dates are ISO strings: `asOf` is the data's own
 * observation date (`YYYY-MM-DD`, what the UI shows), `fetchedAt` is the
 * instant this process pulled it from upstream — they are different things.
 */

/**
 * The state of a bundle's numbers, in aggregate (policy in freshness.ts):
 * - `"live"`: every value came from upstream and is within its age limit
 * - `"mixed"`: some values are out of date or from the snapshot
 * - `"stale"`: upstreams answered, but nothing is within its age limit
 * - `"snapshot"`: every value is from the checked-in snapshot
 */
export type RatesSource = "live" | "snapshot" | "mixed" | "stale";

/** A single published rate: its value and the date it was observed. */
export interface RateObservation {
  /** Decimal percent string, e.g. `"3.82"`. */
  readonly value: string;
  /** The observation's own date (`YYYY-MM-DD`), not when we fetched it. */
  readonly asOf: string;
}

export const BILL_TERMS = [
  "4-week",
  "8-week",
  "13-week",
  "17-week",
  "26-week",
  "52-week",
] as const;

export type BillTerm = (typeof BILL_TERMS)[number];

/** Names one independently published value; an auction is keyed by its term. */
export type RateKey =
  | "sofr"
  | "effectiveFedFunds"
  | "threeMonth"
  | "sixMonth"
  | "mortgage30Year"
  | "yieldCurve"
  | BillTerm;

/** Most recent auction result for one bill term. */
export interface BillAuction {
  readonly term: BillTerm;
  readonly cusip: string;
  /** Auction date (`YYYY-MM-DD`) — the result's observation date. */
  readonly asOf: string;
  readonly issueDate: string;
  readonly maturityDate: string;
  /** High discount rate (bank discount basis), decimal percent string. */
  readonly highRate: string;
  /** Investment rate (coupon-equivalent yield), decimal percent string. */
  readonly investmentRate: string;
}

export interface YieldCurvePoint {
  /** Maturity label: `"1M"`, `"1.5M"`, … `"1Y"`, … `"30Y"`. */
  readonly maturity: string;
  readonly rate: string;
}

export interface YieldCurve {
  /** The curve's publication date (`YYYY-MM-DD`). */
  readonly asOf: string;
  readonly points: readonly YieldCurvePoint[];
}

/**
 * Trailing ~30 calendar days of observations per sparklined series, oldest
 * first. Only business days appear (FRED publishes nothing on weekends and
 * holidays); the newest entry matches the series' headline observation.
 */
export interface RateHistory {
  readonly sofr: readonly RateObservation[];
  readonly effectiveFedFunds: readonly RateObservation[];
  readonly threeMonth: readonly RateObservation[];
  readonly sixMonth: readonly RateObservation[];
}

/** The rate data itself, independent of how fresh it is. */
export interface RatesData {
  readonly policy: {
    readonly sofr: RateObservation;
    readonly effectiveFedFunds: RateObservation;
  };
  readonly bills: {
    readonly threeMonth: RateObservation;
    readonly sixMonth: RateObservation;
  };
  readonly mortgage30Year: RateObservation;
  /** Most recent auction per term, in {@link BILL_TERMS} order. */
  readonly auctions: readonly BillAuction[];
  readonly yieldCurve: YieldCurve;
  /** 30-day observation history for the dashboard sparklines. */
  readonly history: RateHistory;
}

/**
 * Everything the app needs in one shape. Components consume this and never
 * know which upstream a number came from.
 */
export interface RatesBundle extends RatesData {
  readonly source: RatesSource;
  /** Values served from the checked-in snapshot instead of an upstream. */
  readonly fallbacks: readonly RateKey[];
  /** Values older than their publication schedule allows (freshness.ts). */
  readonly stale: readonly RateKey[];
  /** ISO instant the data was fetched (snapshot capture time on fallback). */
  readonly fetchedAt: string;
  /** ISO instant this bundle was built, whatever its values came from. */
  readonly assembledAt: string;
}
