"use client";

/**
 * Client-side bridge to the ledger store. Hydration is manual (the store is
 * built with skipHydration so the server never touches localStorage): on
 * mount we preflight the persisted blob, rehydrate, seed the demo on first
 * visit, and only then report ready — pages hold their skeletons until this
 * flips.
 *
 * The preflight is the corruption gate: zustand silently falls back to an
 * empty store when the blob won't parse, which would quietly discard the
 * user's demo history. Instead a broken blob surfaces as `health: "corrupt"`
 * and the page offers an explicit reset (`recover`) — nothing is deleted
 * until the user says so.
 */

import { useCallback, useEffect, useState } from "react";
import {
  LEDGER_STORAGE_KEY,
  isPersistedLedgerHealthy,
  useLedgerStore,
  type LedgerStore,
  type SeedRates,
} from "@/lib/ledger";

export type LedgerHealth = "loading" | "ready" | "corrupt";

export function useLedger(rates: SeedRates): {
  state: LedgerStore;
  /** Convenience: `health === "ready"`. */
  ready: boolean;
  health: LedgerHealth;
  /** Corruption escape hatch: discard the broken blob and reseed. */
  recover: () => void;
} {
  const state = useLedgerStore();
  const [health, setHealth] = useState<LedgerHealth>("loading");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
      if (raw !== null && !isPersistedLedgerHealthy(raw)) {
        if (!cancelled) setHealth("corrupt");
        return;
      }
      await useLedgerStore.persist.rehydrate();
      if (useLedgerStore.getState().seededAt === null) {
        useLedgerStore.getState().resetDemo(rates);
      } else {
        // Returning visit: extend the seeded history through today (payroll,
        // vendors, revenue, dividends) and settle/mature anything that came
        // due while away, so the demo reads active instead of frozen at the
        // first-visit date. Same-day reloads are a no-op.
        useLedgerStore.getState().catchUpDemo(rates);
      }
      if (!cancelled) setHealth("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [rates]);

  const recover = useCallback(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
    useLedgerStore.getState().resetDemo(rates);
    setHealth("ready");
  }, [rates]);

  return { state, ready: health === "ready", health, recover };
}
