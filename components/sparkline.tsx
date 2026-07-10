/**
 * 30-day rate sparkline: a single recessive line whose only job is shape.
 * Pure SVG with a fixed viewBox, so it renders on the server; the exact
 * values live in the accessible name and the surrounding tile, not on the
 * mark. Rates arrive as decimal strings and are parsed to floats for
 * geometry only — nothing here is money.
 */

import type { RateObservation } from "@/lib/rates/types";
import { cn } from "@/lib/utils";

const W = 96;
const H = 28;
const PAD = 3;

export function Sparkline({
  points,
  label,
  className,
}: {
  /** Oldest → newest, at least two points (the rates schema guarantees it). */
  points: readonly RateObservation[];
  /** Accessible name, e.g. "SOFR, last 30 days". */
  label: string;
  className?: string;
}) {
  const values = points.map((p) => Number(p.value));
  const min = Math.min(...values);
  const max = Math.max(...values);
  // A flat series (min = max) draws as a midline instead of dividing by zero.
  const span = max - min || 1;
  const x = (i: number) => PAD + ((W - 2 * PAD) * i) / (values.length - 1);
  const y = (v: number) => H - PAD - ((H - 2 * PAD) * (v - min)) / span;
  const path = values
    .map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join("");

  const first = points[0];
  const last = points[points.length - 1];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      role="img"
      aria-label={`${label}: from ${first.value}% on ${first.asOf} to ${last.value}% on ${last.asOf}`}
      className={cn("shrink-0", className)}
    >
      <path
        d={path}
        fill="none"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        className="stroke-chart-1"
      />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2} className="fill-chart-1" />
    </svg>
  );
}
