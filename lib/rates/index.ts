/**
 * Public entry point for the rates data layer (server-only — the browser
 * never talks to FRED or Treasury, per ARCHITECTURE.md §2).
 */

import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { assembleRatesBundle } from "./bundle";
import type { RatesBundle } from "./types";

export { BILL_TERMS } from "./types";
export type {
  BillAuction,
  BillTerm,
  RateHistory,
  RateObservation,
  RatesBundle,
  RatesSource,
  YieldCurve,
  YieldCurvePoint,
} from "./types";

/** Cache tag for on-demand invalidation via `revalidateTag("rates")`. */
export const RATES_CACHE_TAG = "rates";

/**
 * Everything the app needs in one shape. Cached with stale-while-revalidate
 * semantics: served from cache, refreshed in the background every 6 hours —
 * upstream traffic can never exceed that cadence no matter how often callers
 * hit this (ARCHITECTURE.md §2). Each payload's `asOf` dates say how old the
 * data itself is; `fetchedAt` says when it was pulled.
 */
export async function getRatesBundle(): Promise<RatesBundle> {
  "use cache";
  cacheLife({
    stale: 300, // client may reuse for 5 minutes without asking the server
    revalidate: 21_600, // 6 hours: serve cached, refresh in the background
    expire: 86_400, // idle for a day → block one request for fresh data
  });
  cacheTag(RATES_CACHE_TAG);
  return assembleRatesBundle();
}
