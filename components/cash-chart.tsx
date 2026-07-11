"use client";

/**
 * Cash-over-time area chart, hand-built SVG (no chart dependency).
 *
 * Follows the dataviz mark spec: one series in the accent hue — 2px line,
 * round joins, the fill a 10% wash to the zero baseline — over recessive 1px
 * hairline gridlines. The hover layer is a vertical crosshair that snaps to
 * the nearest day, an 8px dot with a 2px surface ring, and a tooltip where
 * the value leads and the date follows. Arrow keys walk the series when the
 * chart is focused. No legend: a single series is named by its card title.
 * A visually-hidden table of month-end values keeps the data readable
 * without the pointer.
 *
 * Geometry uses floats (positions only); every displayed amount is formatted
 * from the exact bigint.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { MoneyText } from "@/components/money-text";
import { formatMoneyCompact, money } from "@/lib/money";

export interface CashPoint {
  /** ISO `YYYY-MM-DD`. */
  readonly date: string;
  readonly cents: bigint;
}

const MARGIN = { top: 8, right: 12, bottom: 24, left: 8 } as const;
const Y_LABEL_WIDTH = 44;

const MONTH_LABEL = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
});
const POINT_LABEL = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

function utc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** ~4 clean ticks from 0 to a nice ceiling above `max`. */
function niceTicks(maxDollars: number): number[] {
  if (maxDollars <= 0) return [0, 1];
  const rough = maxDollars / 3.5;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? pow * 10;
  const ticks: number[] = [];
  for (let v = 0; v < maxDollars + step; v += step) ticks.push(v);
  return ticks;
}

export function CashChart({
  points,
  height = 240,
}: {
  points: readonly CashPoint[];
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (el === null) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    if (width === 0 || points.length < 2) return null;
    const plotLeft = MARGIN.left + Y_LABEL_WIDTH;
    const plotRight = width - MARGIN.right;
    const plotTop = MARGIN.top;
    const plotBottom = height - MARGIN.bottom;
    const dollars = points.map((p) => Number(p.cents) / 100);
    const ticks = niceTicks(Math.max(...dollars));
    const yMax = ticks[ticks.length - 1];
    const x = (i: number) =>
      plotLeft + ((plotRight - plotLeft) * i) / (points.length - 1);
    const y = (v: number) => plotBottom - ((plotBottom - plotTop) * v) / yMax;
    const line = dollars
      .map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .join("");
    const area = `${line}L${plotRight},${plotBottom}L${plotLeft},${plotBottom}Z`;
    // One x label at each month boundary, skipping a first label too close
    // to the axis corner to render cleanly.
    const monthTicks = points
      .map((p, i) => ({ i, date: p.date }))
      .filter(({ i, date }) => i > 3 && date.endsWith("-01"));
    return { plotLeft, plotRight, plotTop, plotBottom, ticks, x, y, dollars, line, area, monthTicks };
  }, [width, points, height]);

  // Month-end rows for the screen-reader table.
  const monthEnds = useMemo(
    () =>
      points.filter(
        (p, i) => i === points.length - 1 || (i + 1 < points.length && points[i + 1].date.endsWith("-01")),
      ),
    [points],
  );

  function indexFromClientX(clientX: number): number | null {
    if (geometry === null) return null;
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect === undefined) return null;
    const px = clientX - rect.left;
    const t = (px - geometry.plotLeft) / (geometry.plotRight - geometry.plotLeft);
    return Math.max(0, Math.min(points.length - 1, Math.round(t * (points.length - 1))));
  }

  const hovered = hover !== null && geometry !== null ? points[hover] : null;
  const tooltipFlip =
    hover !== null && geometry !== null
      ? geometry.x(hover) > width - 140
      : false;

  return (
    <div
      ref={containerRef}
      className="relative w-full select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring/50"
      style={{ height }}
      tabIndex={0}
      role="img"
      aria-label={`Cash position over the last ${points.length} days, from ${
        points.length > 0 ? POINT_LABEL.format(utc(points[0].date)) : ""
      } to ${points.length > 0 ? POINT_LABEL.format(utc(points[points.length - 1].date)) : ""}`}
      data-testid="cash-chart"
      onPointerMove={(e) => setHover(indexFromClientX(e.clientX))}
      onPointerLeave={() => setHover(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const step = e.key === "ArrowRight" ? 1 : -1;
          setHover((h) =>
            Math.max(0, Math.min(points.length - 1, (h ?? points.length - 1) + step)),
          );
        }
        if (e.key === "Escape") setHover(null);
      }}
      onBlur={() => setHover(null)}
    >
      {points.length < 2 && (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          Not enough history to chart yet
        </div>
      )}
      {geometry !== null && (
        <svg width={width} height={height} aria-hidden="true" className="absolute inset-0">
          {/* hairline gridlines + y labels (skip the zero line; the baseline carries it) */}
          {geometry.ticks.map((tick, i) => (
            <g key={tick}>
              {i > 0 && (
                <line
                  x1={geometry.plotLeft}
                  x2={geometry.plotRight}
                  y1={geometry.y(tick)}
                  y2={geometry.y(tick)}
                  className="stroke-border"
                  strokeWidth={1}
                />
              )}
              <text
                x={geometry.plotLeft - 8}
                y={geometry.y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-muted-foreground text-[10px]"
              >
                {tick === 0 ? "$0" : formatMoneyCompact(money(BigInt(Math.round(tick)) * 100n))}
              </text>
            </g>
          ))}
          {/* baseline */}
          <line
            x1={geometry.plotLeft}
            x2={geometry.plotRight}
            y1={geometry.plotBottom}
            y2={geometry.plotBottom}
            className="stroke-border"
            strokeWidth={1}
          />
          {/* x month labels */}
          {geometry.monthTicks.map(({ i, date }) => (
            <text
              key={date}
              x={geometry.x(i)}
              y={height - 6}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {MONTH_LABEL.format(utc(date))}
            </text>
          ))}
          {/* the series: 10% wash + 2px line */}
          <path d={geometry.area} className="fill-chart-1/10" />
          <path
            d={geometry.line}
            className="stroke-chart-1"
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* crosshair + marker */}
          {hover !== null && (
            <g>
              <line
                x1={geometry.x(hover)}
                x2={geometry.x(hover)}
                y1={geometry.plotTop}
                y2={geometry.plotBottom}
                className="stroke-muted-foreground/40"
                strokeWidth={1}
              />
              <circle
                cx={geometry.x(hover)}
                cy={geometry.y(geometry.dollars[hover])}
                r={4}
                className="fill-chart-1 stroke-card"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
      )}

      {hovered !== null && hover !== null && geometry !== null && (
        <div
          className="pointer-events-none absolute z-10 rounded-md border bg-popover px-2.5 py-1.5 shadow-sm"
          style={{
            left: geometry.x(hover),
            top: Math.max(0, geometry.y(geometry.dollars[hover]) - 56),
            transform: tooltipFlip ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
          }}
        >
          <div className="text-sm font-medium">
            <MoneyText cents={hovered.cents} />
          </div>
          <div className="text-xs text-muted-foreground">
            {POINT_LABEL.format(utc(hovered.date))}
          </div>
        </div>
      )}

      {/* The data, reachable without a pointer. */}
      <table className="sr-only">
        <caption>Cash position at each month end</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Total cash</th>
          </tr>
        </thead>
        <tbody>
          {monthEnds.map((p) => (
            <tr key={p.date}>
              <td>{p.date}</td>
              <td>
                <MoneyText cents={p.cents} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Skeleton with the chart's exact footprint. */
export function CashChartSkeleton({ height = 240 }: { height?: number }) {
  return (
    <div style={{ height }} className="w-full animate-pulse rounded-md bg-muted/50" />
  );
}
