/**
 * Public entry point for the rates data layer (server-only — the browser
 * never talks to FRED or Treasury, per ARCHITECTURE.md §2).
 */

import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { assembleRatesBundle } from "./bundle";
import { isBundleExpired, reassessBundle } from "./freshness";
import type { RatesBundle } from "./types";

export { BILL_TERMS } from "./types";
export type {
  BillAuction,
  BillTerm,
  RateHistory,
  RateKey,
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
 *
 * For static pages. `expire` is not a guarantee there: Vercel's page cache
 * serves a prerendered page, however old, to the first visitor after a quiet
 * spell. Such pages correct themselves through `RatesProvider`. Anything
 * already rendering per request should call {@link getCurrentRatesBundle}.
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

/**
 * The cached bundle, checked against the clock on every request. Freshness is
 * re-judged now rather than when the bundle was cached, and a bundle past the
 * cache's expiry is rebuilt instead of served, whatever the host's cache did.
 * Request-time only: calling it opts the caller out of prerendering.
 */
export async function getCurrentRatesBundle(): Promise<RatesBundle> {
  await connection();
  const now = new Date();
  const cached = await getRatesBundle();
  return isBundleExpired(cached, now) ? assembleRatesBundle() : reassessBundle(cached, now);
}
