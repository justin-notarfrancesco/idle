/**
 * FRED (Federal Reserve Economic Data) client.
 *
 * Requires `FRED_API_KEY` (server-only, ~120 req/min budget — we spend five
 * requests per bundle refresh). Docs:
 * https://fred.stlouisfed.org/docs/api/fred/series_observations.html
 */

import { fredObservationsResponseSchema, normalizeRate, type FredObservation } from "./schemas";
import type { RateObservation } from "./types";

const FRED_OBSERVATIONS_URL = "https://api.stlouisfed.org/fred/series/observations";

/** FRED reports `"."` for dates with no observation (weekends, holidays). */
export const FRED_MISSING_VALUE = ".";

/** The series the dashboard consumes. */
export const FRED_SERIES = {
  sofr: "SOFR",
  effectiveFedFunds: "EFFR",
  tbill3Month: "DTB3",
  tbill6Month: "DTB6",
  mortgage30Year: "MORTGAGE30US",
} as const;

/**
 * Recent observations to request: enough business days to ride out holiday
 * gaps in daily series, and enough weeks for the weekly mortgage series.
 */
const OBSERVATION_LIMIT = 20;

/** Calendar days of trailing history the sparklines consume. */
export const HISTORY_DAYS = 30;

/**
 * Rows to request when history is wanted: 30 calendar days is at most 22
 * business days; 45 leaves generous headroom for holiday `"."` rows.
 */
const HISTORY_LIMIT = 45;

const REQUEST_TIMEOUT_MS = 10_000;

export class FredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FredError";
  }
}

export interface FredClientOptions {
  readonly apiKey: string;
  /** Injectable for tests; defaults to global fetch. */
  readonly fetchImpl?: typeof fetch;
}

async function fetchObservations(
  seriesId: string,
  limit: number,
  { apiKey, fetchImpl = fetch }: FredClientOptions,
): Promise<readonly FredObservation[]> {
  const url = new URL(FRED_OBSERVATIONS_URL);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("sort_order", "desc");
  url.searchParams.set("limit", String(limit));

  const response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new FredError(`FRED ${seriesId}: HTTP ${response.status}`);
  }
  return fredObservationsResponseSchema.parse(await response.json()).observations;
}

/**
 * Fetch the most recent published value of a FRED series.
 *
 * Error messages never include the request URL — it carries the API key.
 */
export async function fetchLatestFredRate(
  seriesId: string,
  options: FredClientOptions,
): Promise<RateObservation> {
  const observations = await fetchObservations(seriesId, OBSERVATION_LIMIT, options);
  return latestFredObservation(observations, seriesId);
}

/** A series' headline value together with its recent history. */
export interface FredSeriesHistory {
  readonly latest: RateObservation;
  /** Oldest → newest, within {@link HISTORY_DAYS} of the latest observation. */
  readonly history: readonly RateObservation[];
}

/**
 * Fetch a series' latest value plus its trailing {@link HISTORY_DAYS} of
 * observations in one request — the bundle uses this for every sparklined
 * series so history support costs no extra FRED traffic.
 */
export async function fetchFredRateHistory(
  seriesId: string,
  options: FredClientOptions,
): Promise<FredSeriesHistory> {
  const observations = await fetchObservations(seriesId, HISTORY_LIMIT, options);
  return fredObservationHistory(observations, seriesId);
}

/**
 * Reduce a `sort_order=desc` response to the latest observation plus the
 * trailing `days` of history (ascending), dropping `"."` missing rows. The
 * window is anchored to the newest observation's own date, not the wall
 * clock, so a stale series still yields a coherent sparkline.
 */
export function fredObservationHistory(
  observations: readonly FredObservation[],
  seriesId: string,
  days: number = HISTORY_DAYS,
): FredSeriesHistory {
  const latest = latestFredObservation(observations, seriesId);
  const cutoff = new Date(Date.parse(`${latest.asOf}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const history = observations
    .filter((o) => o.value !== FRED_MISSING_VALUE && o.date >= cutoff && o.date <= latest.asOf)
    .map((o): RateObservation => ({ value: normalizeRate(o.value), asOf: o.date }))
    .reverse();
  return { latest, history };
}

/**
 * Pick the most recent non-missing observation from a `sort_order=desc`
 * response, skipping FRED's `"."` placeholder.
 */
export function latestFredObservation(
  observations: readonly FredObservation[],
  seriesId: string,
): RateObservation {
  for (const observation of observations) {
    if (observation.value !== FRED_MISSING_VALUE) {
      return { value: normalizeRate(observation.value), asOf: observation.date };
    }
  }
  throw new FredError(`FRED ${seriesId}: no non-missing observations in the last ${observations.length}`);
}
