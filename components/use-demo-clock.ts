"use client";

/**
 * The ticking demo clock: wall time plus the ledger's `clockOffsetMs`,
 * re-read every second. Returns null until the caller reports the ledger
 * hydrated so prerendered HTML never contains a clock reading — the same
 * discipline as every other client-only figure in the app.
 */

import { useEffect, useState } from "react";
import { useLedgerStore } from "@/lib/ledger";

export function useDemoNow(ready: boolean): Date | null {
  const clockOffsetMs = useLedgerStore((state) => state.clockOffsetMs);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    if (!ready) return;
    const tick = () => setNow(new Date(Date.now() + clockOffsetMs));
    tick();
    const interval = setInterval(tick, 1_000);
    return () => clearInterval(interval);
  }, [ready, clockOffsetMs]);
  return now;
}
