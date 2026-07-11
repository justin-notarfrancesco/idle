"use client";

/**
 * Degraded-mode honesty: when every upstream rate source failed and the app
 * is serving the bundled snapshot, say so in one persistent line under the
 * top bar. `"mixed"` (some sources live, some snapshot) stays quiet here —
 * each figure already carries its own "as of" stamp; a page-wide banner is
 * reserved for the everything-is-down case.
 */

import { CloudOffIcon } from "lucide-react";
import {
  useRatesFreshness,
  type RatesFreshness,
} from "@/components/use-rates-freshness";

function snapshotDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function SnapshotBanner({ initial }: { initial: RatesFreshness }) {
  const { freshness } = useRatesFreshness(initial);
  if (freshness.source !== "snapshot") return null;
  return (
    <div
      role="status"
      data-testid="snapshot-banner"
      className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs text-amber-700 md:px-6 dark:text-amber-400"
    >
      <CloudOffIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>
        Live rate sources are unreachable — figures come from a bundled
        snapshot captured {snapshotDate(freshness.fetchedAt)}. The simulation
        still works; yields may be stale.
      </span>
    </div>
  );
}
