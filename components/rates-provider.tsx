"use client";

/**
 * The page's one copy of the rates. Static pages arrive with whatever bundle
 * they were built with, which a cold cache can make weeks old, so on mount
 * this re-judges that bundle against the visitor's clock and then replaces it
 * with /api/rates (rendered per request, never that old). Numbers, dates and
 * the live/stale label always change together: a fresh stamp can never sit
 * next to an old number.
 *
 * Until that check lands `checked` is false, and nothing may say "live".
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SeedRates } from "@/lib/ledger";
import { reassessBundle } from "@/lib/rates/freshness";
import type { RatesBundle } from "@/lib/rates/types";

interface RatesState {
  readonly bundle: RatesBundle;
  /** The bundle has been judged against the current time in this browser. */
  readonly checked: boolean;
  readonly refreshing: boolean;
}

const RatesContext = createContext<RatesState | null>(null);

export function RatesProvider({
  initial,
  children,
}: {
  initial: RatesBundle;
  children: ReactNode;
}) {
  const [state, setState] = useState<RatesState>({
    bundle: initial,
    checked: false,
    refreshing: false,
  });

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setState({
        bundle: reassessBundle(initial, new Date()),
        checked: true,
        refreshing: true,
      });
      try {
        const response = await fetch("/api/rates", { signal: controller.signal });
        if (response.ok) {
          const bundle = (await response.json()) as RatesBundle;
          setState({
            bundle: reassessBundle(bundle, new Date()),
            checked: true,
            refreshing: false,
          });
          return;
        }
      } catch {
        // Keep the page's own numbers; they are already labeled by their age.
      }
      if (!controller.signal.aborted) setState((s) => ({ ...s, refreshing: false }));
    })();
    return () => controller.abort();
  }, [initial]);

  return <RatesContext value={state}>{children}</RatesContext>;
}

export function useRates(): RatesState {
  const state = useContext(RatesContext);
  if (state === null) throw new Error("useRates must be used inside RatesProvider");
  return state;
}

/** The slice the demo ledger prices from, referentially stable per bundle. */
export function useSeedRates(): SeedRates {
  const { auctions, policy } = useRates().bundle;
  const moneyMarketRatePct = policy.sofr.value;
  return useMemo(() => ({ auctions, moneyMarketRatePct }), [auctions, moneyMarketRatePct]);
}
