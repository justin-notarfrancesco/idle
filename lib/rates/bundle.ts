/**
 * Bundle assembly: fan out to FRED and Treasury, degrade per value to the
 * checked-in snapshot, and return one shape for the whole app. Callers go
 * through `getRatesBundle()` in index.ts, which adds the 6-hour cache; this
 * module stays cache-free so it is unit-testable.
 */

import { FRED_SERIES, fetchLatestFredRate } from "./fred";
import { loadSnapshot } from "./snapshot";
import { fetchRecentBillAuctions, fetchParYieldCurve } from "./treasury";
import type { RatesBundle, RatesSource } from "./types";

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
 * value. `source` reports the aggregate: `"live"` (all upstream), `"snapshot"`
 * (all fallback — e.g. no key and Treasury down), or `"mixed"`.
 */
export async function assembleRatesBundle(options: AssembleOptions = {}): Promise<RatesBundle> {
  const { fetchImpl = fetch, now = () => new Date() } = options;
  const fredApiKey = options.fredApiKey ?? process.env.FRED_API_KEY;
  const snapshot = loadSnapshot();

  let liveCount = 0;
  let snapshotCount = 0;
  /** Run one upstream call, falling back to its snapshot value on any error. */
  const attempt = async <T>(fetcher: (() => Promise<T>) | null, fallback: T): Promise<T> => {
    if (fetcher !== null) {
      try {
        const value = await fetcher();
        liveCount += 1;
        return value;
      } catch {
        // Degrade quietly: a missing key, network failure, or schema change
        // must never take the app down. The bundle's `source` reports it.
      }
    }
    snapshotCount += 1;
    return fallback;
  };

  const fredRate = (seriesId: string) =>
    fredApiKey === undefined || fredApiKey === ""
      ? null
      : () => fetchLatestFredRate(seriesId, { apiKey: fredApiKey, fetchImpl });

  const [sofr, effectiveFedFunds, threeMonth, sixMonth, mortgage30Year, auctions, yieldCurve] =
    await Promise.all([
      attempt(fredRate(FRED_SERIES.sofr), snapshot.data.policy.sofr),
      attempt(fredRate(FRED_SERIES.effectiveFedFunds), snapshot.data.policy.effectiveFedFunds),
      attempt(fredRate(FRED_SERIES.tbill3Month), snapshot.data.bills.threeMonth),
      attempt(fredRate(FRED_SERIES.tbill6Month), snapshot.data.bills.sixMonth),
      attempt(fredRate(FRED_SERIES.mortgage30Year), snapshot.data.mortgage30Year),
      attempt(() => fetchRecentBillAuctions({ fetchImpl, now }), snapshot.data.auctions),
      attempt(() => fetchParYieldCurve({ fetchImpl, now }), snapshot.data.yieldCurve),
    ]);

  const source: RatesSource =
    snapshotCount === 0 ? "live" : liveCount === 0 ? "snapshot" : "mixed";

  return {
    source,
    // For a pure-snapshot bundle the honest fetch time is when the snapshot
    // was captured, not when this function ran.
    fetchedAt: source === "snapshot" ? snapshot.capturedAt : now().toISOString(),
    policy: { sofr, effectiveFedFunds },
    bills: { threeMonth, sixMonth },
    mortgage30Year,
    auctions,
    yieldCurve,
  };
}
