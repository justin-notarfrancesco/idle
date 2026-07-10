import type { ReactNode } from "react";
import { AsOf } from "@/components/as-of";
import { Sparkline } from "@/components/sparkline";
import { Card } from "@/components/ui/card";
import type { RateObservation } from "@/lib/rates/types";

/**
 * One rate with a name, a freshness stamp, and its 30-day shape — the rate
 * environment's workhorse tile. Server-renderable; the AsOf tooltip is the
 * only client island inside.
 */
export function RateStat({
  label,
  observation,
  history,
  source,
}: {
  label: string;
  observation: RateObservation;
  /** 30-day history from the rates bundle, oldest first. */
  history: readonly RateObservation[];
  /** Provenance note for the AsOf tooltip. */
  source: ReactNode;
}) {
  return (
    <Card size="sm" className="gap-1 px-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[13px] text-muted-foreground">{label}</div>
        <AsOf value={observation.asOf} source={source} />
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="text-lg/6 font-medium tabular-nums">{observation.value}%</div>
        <Sparkline points={history} label={`${label}, last 30 days`} />
      </div>
    </Card>
  );
}
