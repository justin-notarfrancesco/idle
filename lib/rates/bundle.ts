/**
 * Bundle assembly: fan out to FRED and Treasury, degrade per value to the
 * checked-in snapshot, and return one shape for the whole app. Callers go
 * through `getRatesBundle()` in index.ts, which adds the 6-hour cache; this
 * module stays cache-free so it is unit-testable.
 */

import {
  FRED_SERIES,
  fetchFredRateHistory,
  fetchLatestFredRate,
  type FredSeriesHistory,
} from "./fred";
import { loadSnapshot } from "./snapshot";
import { describeSource, staleRates } from "./freshness";
import {
  fetchParYieldCurve,
  fetchRecentBillAuctions,
  fetchTreasuryDirectBillAuctions,
  newestPerTerm,
} from "./treasury";
import {
  BILL_TERMS,
  type BillAuction,
  type RateHistory,
  type RateKey,
  type RatesBundle,
  type RatesData,
} from "./types";

export interface AssembleOptions {
  /** Defaults to `process.env.FRED_API_KEY`; FRED is skipped when absent. */
  readonly fredApiKey?: string;
  /** Injectable for tests; defaults to global fetch. */
  readonly fetchImpl?: typeof fetch;
  /** Injectable clock for tests; defaults to `() => new Date()`. */
  readonly now?: () => Date;
}

/**
 * Fetch everything the dashboard needs, falling back to the snapshot per
 * value. `source` reports the aggregate, judged on each value's own date and
 * origin (freshness.ts) — never on whether a request succeeded.
 */
export async function assembleRatesBundle(options: AssembleOptions = {}): Promise<RatesBundle> {
  const { fetchImpl = fetch, now = () => new Date() } = options;
  const fredApiKey = options.fredApiKey ?? process.env.FRED_API_KEY;
  const snapshot = loadSnapshot();

  const fallbacks: RateKey[] = [];
  /** Run one upstream call, falling back to its snapshot value on any error. */
  const attempt = async <T>(
    key: RateKey,
    fetcher: (() => Promise<T>) | null,
    fallback: T,
  ): Promise<T> => {
    if (fetcher !== null) {
      try {
        return await fetcher();
      } catch {
        // Degrade quietly: a missing key, network failure, or schema change
        // must never take the app down. The bundle's `source` reports it.
      }
    }
    fallbacks.push(key);
    return fallback;
  };

  /** One auction feed; a failure leaves its terms to the other feed. */
  const auctionFeed = async (
    fetcher: typeof fetchRecentBillAuctions,
  ): Promise<readonly BillAuction[]> => {
    try {
      return await fetcher({ fetchImpl, now });
    } catch {
      return [];
    }
  };

  const hasKey = fredApiKey !== undefined && fredApiKey !== "";
  const fredRate = (seriesId: string) =>
    hasKey ? () => fetchLatestFredRate(seriesId, { apiKey: fredApiKey, fetchImpl }) : null;
  // Sparklined series pull latest + 30-day history in one request; a series
  // degrades to the snapshot as a unit so its headline and sparkline always
  // agree with each other.
  const fredSeries = (seriesId: string) =>
    hasKey ? () => fetchFredRateHistory(seriesId, { apiKey: fredApiKey, fetchImpl }) : null;
  const snapshotSeries = (name: keyof RateHistory): FredSeriesHistory => ({
    latest:
      name === "sofr" || name === "effectiveFedFunds"
        ? snapshot.data.policy[name]
        : snapshot.data.bills[name],
    history: snapshot.data.history[name],
  });

  const [sofr, effectiveFedFunds, threeMonth, sixMonth, mortgage30Year, fiscalData, treasuryDirect, yieldCurve] =
    await Promise.all([
      attempt("sofr", fredSeries(FRED_SERIES.sofr), snapshotSeries("sofr")),
      attempt("effectiveFedFunds", fredSeries(FRED_SERIES.effectiveFedFunds), snapshotSeries("effectiveFedFunds")),
      attempt("threeMonth", fredSeries(FRED_SERIES.tbill3Month), snapshotSeries("threeMonth")),
      attempt("sixMonth", fredSeries(FRED_SERIES.tbill6Month), snapshotSeries("sixMonth")),
      attempt(
        "mortgage30Year",
        fredRate(FRED_SERIES.mortgage30Year),
        snapshot.data.mortgage30Year,
      ),
      auctionFeed(fetchRecentBillAuctions),
      auctionFeed(fetchTreasuryDirectBillAuctions),
      attempt(
        "yieldCurve",
        () => fetchParYieldCurve({ fetchImpl, now }),
        snapshot.data.yieldCurve,
      ),
    ]);

  // Per term: the newer of the two feeds, and the snapshot only when it is
  // newer than both or neither has the term.
  const upstream = [...fiscalData, ...treasuryDirect];
  const auctions = newestPerTerm(upstream, snapshot.data.auctions);
  fallbacks.push(
    ...BILL_TERMS.filter((term) => !upstream.includes(auctions.find((a) => a.term === term)!)),
  );

  const assembled = now();
  const data: RatesData = {
    policy: { sofr: sofr.latest, effectiveFedFunds: effectiveFedFunds.latest },
    bills: { threeMonth: threeMonth.latest, sixMonth: sixMonth.latest },
    mortgage30Year,
    auctions,
    yieldCurve,
    history: {
      sofr: sofr.history,
      effectiveFedFunds: effectiveFedFunds.history,
      threeMonth: threeMonth.history,
      sixMonth: sixMonth.history,
    },
  };
  const stale = staleRates(data, assembled);
  const source = describeSource(fallbacks, stale);
  return {
    ...data,
    source,
    fallbacks,
    stale,
    // For a pure-snapshot bundle the honest fetch time is when the snapshot
    // was captured, not when this function ran.
    fetchedAt: source === "snapshot" ? snapshot.capturedAt : assembled.toISOString(),
    assembledAt: assembled.toISOString(),
  };
}
