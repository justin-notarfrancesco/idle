"use client";

/**
 * Client-side bridge to the ledger store. Hydration is manual (the store is
 * built with skipHydration so the server never touches localStorage): on
 * mount we rehydrate, seed the demo on first visit, and only then report
 * ready — pages hold their skeletons until this flips.
 */

import { useEffect, useState } from "react";
import { useLedgerStore, type LedgerStore, type SeedRates } from "@/lib/ledger";

export function useLedger(rates: SeedRates): {
  state: LedgerStore;
  ready: boolean;
} {
  const state = useLedgerStore();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await useLedgerStore.persist.rehydrate();
      if (useLedgerStore.getState().seededAt === null) {
        useLedgerStore.getState().resetDemo(rates);
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [rates]);

  return { state, ready };
}
