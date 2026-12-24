"use client";

/**
 * Degraded-mode honesty: when no rate on the page is current — every source
 * failed and the app is serving the bundled snapshot, or every source answered
 * with old data — say so in one persistent line under the top bar. `"mixed"`
 * stays quiet here — each figure already carries its own "as of" stamp; a
 * page-wide banner is reserved for the nothing-is-current case.
 */

import { CloudOffIcon } from "lucide-react";
import { useRates } from "@/components/rates-provider";

function snapshotDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function SnapshotBanner() {
  const { bundle } = useRates();
  if (bundle.source !== "snapshot" && bundle.source !== "stale") return null;
  return (
    <div
      role="status"
      data-testid="snapshot-banner"
      className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs text-amber-700 md:px-6 dark:text-amber-400"
    >
      <CloudOffIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>
        {bundle.source === "snapshot"
          ? `Live rate sources are unreachable — figures come from a bundled snapshot captured ${snapshotDate(bundle.fetchedAt)}.`
          : "Rate sources have stopped publishing new data — every figure is out of date."}{" "}
        The simulation still works; yields may be stale.
      </span>
    </div>
  );
}
