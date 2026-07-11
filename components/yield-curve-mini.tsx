/**
 * Mini yield curve of the six tracked bill auctions: investment rate
 * (bond-equivalent yield, straight from each auction result) against days to
 * maturity. Pure server-rendered SVG — six points don't need a hover layer;
 * every value is printed right on the mark and repeated in an sr-only table.
 * The 13-week point is emphasized because it anchors the yield-lost math.
 */

import { TERM_DAYS } from "@/lib/ledger";
import type { BillAuction } from "@/lib/rates/types";

const W = 560;
const H = 150;
const MARGIN = { top: 22, right: 20, bottom: 24, left: 20 } as const;

const TERM_LABEL: Record<string, string> = {
  "4-week": "4w",
  "8-week": "8w",
  "13-week": "13w",
  "17-week": "17w",
  "26-week": "26w",
  "52-week": "52w",
};

export function YieldCurveMini({ auctions }: { auctions: readonly BillAuction[] }) {
  const points = [...auctions]
    .sort((a, b) => TERM_DAYS[a.term] - TERM_DAYS[b.term])
    .map((auction) => ({
      auction,
      days: TERM_DAYS[auction.term],
      rate: Number(auction.investmentRate),
    }));
  const rates = points.map((p) => p.rate);
  const minRate = Math.min(...rates);
  const maxRate = Math.max(...rates);
  const span = maxRate - minRate || 1;
  const maxDays = points[points.length - 1].days;

  const x = (days: number) =>
    MARGIN.left + ((W - MARGIN.left - MARGIN.right) * days) / maxDays;
  const y = (rate: number) =>
    H - MARGIN.bottom - ((H - MARGIN.top - MARGIN.bottom) * (rate - minRate)) / span;
  const line = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.days).toFixed(1)},${y(p.rate).toFixed(1)}`)
    .join("");

  // Value labels sit 9px above their point; when neighbors crowd (the short
  // end of the curve), every other label is lifted a line higher.
  const labelY: number[] = [];
  for (const [i, p] of points.entries()) {
    let ly = y(p.rate) - 9;
    if (i > 0 && x(p.days) - x(points[i - 1].days) < 48 && Math.abs(labelY[i - 1] - ly) < 12) {
      ly = labelY[i - 1] - 11;
    }
    labelY.push(ly);
  }

  return (
    <>
      {/* Decorative to assistive tech — the sr-only table below is the data. */}
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" aria-hidden="true">
        <path
          d={line}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-chart-1"
        />
        {points.map(({ auction, days, rate }, i) => {
          const anchor = days === maxDays ? "end" : days === points[0].days ? "start" : "middle";
          const emphasized = auction.term === "13-week";
          return (
            <g key={auction.term}>
              <circle
                cx={x(days)}
                cy={y(rate)}
                r={emphasized ? 4 : 3}
                className={
                  emphasized ? "fill-chart-1 stroke-card" : "fill-card stroke-chart-1"
                }
                strokeWidth={emphasized ? 2 : 1.5}
              />
              <text
                x={x(days)}
                y={labelY[i]}
                textAnchor={anchor}
                className={
                  emphasized
                    ? "fill-foreground text-[11px] font-medium"
                    : "fill-muted-foreground text-[10px]"
                }
              >
                {auction.investmentRate}%
              </text>
              <text
                x={x(days)}
                y={H - 6}
                textAnchor={anchor}
                className="fill-muted-foreground text-[10px]"
              >
                {TERM_LABEL[auction.term]}
              </text>
            </g>
          );
        })}
      </svg>

      {/* The curve, reachable without eyes on the SVG. (The wrapper div
          takes the sr-only clipping — a table treats width:1px as a minimum
          and would widen the page.) */}
      <div className="sr-only">
        <table>
          <caption>Treasury bill investment rates by maturity, latest auctions</caption>
          <thead>
            <tr>
              <th scope="col">Term</th>
              <th scope="col">Investment rate</th>
              <th scope="col">Auction date</th>
            </tr>
          </thead>
          <tbody>
            {points.map(({ auction }) => (
              <tr key={auction.term}>
                <td>{auction.term}</td>
                <td>{auction.investmentRate}%</td>
                <td>{auction.asOf}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
