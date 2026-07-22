import type { RatesSource } from "@/lib/rates";

/**
 * A slow marquee of the real rates the whole product is priced from — proof,
 * in motion, that the numbers on this page are live market data and not props.
 * The scroll is pure CSS (globals.css, motion-gated) and pauses on hover; the
 * track carries two identical copies so the loop has no seam.
 */

export interface RateTick {
  readonly label: string;
  readonly value: string;
  readonly asOf: string;
}

function SourcePill({ source }: { source: RatesSource }) {
  const live = source === "live";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span
        aria-hidden
        className={
          live
            ? "relative flex size-2 rounded-full bg-chart-1"
            : "relative flex size-2 rounded-full bg-muted-foreground"
        }
      >
        {live && (
          <span className="absolute inset-0 rounded-full bg-chart-1 opacity-75 motion-safe:animate-ping" />
        )}
      </span>
      {live ? "Live" : source === "snapshot" ? "Snapshot" : "Mixed"} feed
    </span>
  );
}

function Tick({ tick }: { tick: RateTick }) {
  return (
    <span className="inline-flex items-baseline gap-2 whitespace-nowrap px-6">
      <span className="text-sm text-muted-foreground">{tick.label}</span>
      <span className="text-sm font-semibold tabular-nums">{tick.value}%</span>
      <span className="text-xs text-muted-foreground/70">as of {tick.asOf}</span>
    </span>
  );
}

export function RatesTicker({
  ticks,
  source,
}: {
  ticks: readonly RateTick[];
  source: RatesSource;
}) {
  return (
    <section
      aria-label="Live reference rates"
      className="marquee relative flex items-center gap-4 overflow-hidden border-y bg-card/40 py-3"
    >
      <div className="z-10 flex shrink-0 items-center border-r pr-4 pl-6">
        <SourcePill source={source} />
      </div>
      <div className="relative flex-1 overflow-hidden">
        {/* Edge fades so ticks dissolve rather than clip at the margins. */}
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-background to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-background to-transparent" />
        <div className="marquee-track flex w-max">
          <div className="flex">
            {ticks.map((tick) => (
              <Tick key={tick.label} tick={tick} />
            ))}
          </div>
          <div className="flex" aria-hidden>
            {ticks.map((tick) => (
              <Tick key={`dup-${tick.label}`} tick={tick} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
