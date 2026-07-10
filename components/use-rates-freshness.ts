"use client";

/**
 * The latency-masking half of the rates story. The page arrives with the
 * server's cached bundle already rendered — possibly hours stale, never
 * blocking. This hook then revalidates once in the background against
 * /api/rates (which is itself served from the 6-hour cache, so polling is
 * free) and updates the freshness stamp in place. The UI shows a quiet pulse
 * while the check runs; it never shows a spinner and never blanks a number.
 */

import { useEffect, useState } from "react";

export interface RatesFreshness {
  /** ISO instant the bundle was fetched from upstream. */
  readonly fetchedAt: string;
  /** Where the numbers came from, in aggregate. */
  readonly source: "live" | "snapshot" | "mixed";
}

export function useRatesFreshness(initial: RatesFreshness): {
  freshness: RatesFreshness;
  refreshing: boolean;
} {
  const [freshness, setFreshness] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setRefreshing(true);
      try {
        const response = await fetch("/api/rates", { signal: controller.signal });
        if (!response.ok) return;
        const bundle = (await response.json()) as RatesFreshness;
        setFreshness({ fetchedAt: bundle.fetchedAt, source: bundle.source });
      } catch {
        // Stale data is the designed fallback; a failed refresh changes nothing.
      } finally {
        setRefreshing(false);
      }
    })();
    return () => controller.abort();
  }, []);

  return { freshness, refreshing };
}
