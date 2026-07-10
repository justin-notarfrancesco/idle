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

/**
 * Fetch the most recent published value of a FRED series.
 *
 * Error messages never include the request URL — it carries the API key.
 */
export async function fetchLatestFredRate(
  seriesId: string,
  { apiKey, fetchImpl = fetch }: FredClientOptions,
): Promise<RateObservation> {
  const url = new URL(FRED_OBSERVATIONS_URL);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("sort_order", "desc");
  url.searchParams.set("limit", String(OBSERVATION_LIMIT));

  const response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new FredError(`FRED ${seriesId}: HTTP ${response.status}`);
  }
  const parsed = fredObservationsResponseSchema.parse(await response.json());
  return latestFredObservation(parsed.observations, seriesId);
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
