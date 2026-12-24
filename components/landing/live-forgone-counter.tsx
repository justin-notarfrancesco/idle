"use client";

/**
 * The hero showpiece: a to-the-cent counter that ticks up in real time,
 * showing what an illustrative balance has forgone since the start of the year
 * by sitting in checking instead of 13-week T-bills — at the same auction
 * rate the rest of the site quotes.
 *
 * The value is never accumulated tick-to-tick; each tick recomputes it from
 * total elapsed milliseconds through {@link accrualOverMs}, the same exact
 * bigint primitive the dashboard counter uses, so it can run for hours (or be
 * left in a background tab and returned to) without ever drifting a cent. Each
 * tick writes straight to the DOM node — no React state, no re-renders. A
 * reader who asks for reduced motion gets the correct figure written once and
 * sitting still.
 *
 * A ~4/sec interval (not requestAnimationFrame) drives it: the number moves
 * well under a cent per frame, so paint-synced 60fps buys nothing, and an
 * interval keeps counting in a backgrounded tab where rAF is suspended.
 */

import { useEffect, useRef } from "react";
import { formatAsOf } from "@/components/as-of";
import {
  CHECKING_APY_PCT,
  accrualOverMs,
  type BillYield,
} from "@/lib/analysis";
import { formatMoney, money } from "@/lib/money";

/** An illustrative seed-stage balance — clearly labeled, not anyone's ledger. */
const ILLUSTRATIVE_BALANCE_CENTS = 250_000_000n; // $2,500,000.00

function yearStartMs(nowMs: number): number {
  return Date.UTC(new Date(nowMs).getUTCFullYear(), 0, 1);
}

export function LiveForgoneCounter({
  bill,
  stale,
}: {
  bill: BillYield;
  /** The auction behind `bill` is out of date: say so instead of "counting". */
  stale: boolean;
}) {
  const outputRef = useRef<HTMLOutputElement>(null);
  const rates = { billYieldPct: bill.beyPct, checkingYieldPct: CHECKING_APY_PCT };

  // Deterministic seed shared by server and first client render (no hydration
  // mismatch): the accrual as of the auction date the yield is quoted from.
  const seedFormatted = formatMoney(
    money(
      accrualOverMs(
        ILLUSTRATIVE_BALANCE_CENTS,
        rates,
        Math.max(0, Date.parse(bill.asOf) - yearStartMs(Date.parse(bill.asOf))),
      ),
    ),
  );

  useEffect(() => {
    const node = outputRef.current;
    if (node === null) return;

    const render = () => {
      const now = Date.now();
      const cents = accrualOverMs(
        ILLUSTRATIVE_BALANCE_CENTS,
        rates,
        Math.max(0, now - yearStartMs(now)),
      );
      const text = formatMoney(money(cents));
      node.textContent = text;
      node.setAttribute(
        "aria-label",
        `${text} forgone so far this year on an illustrative $2.5 million balance`,
      );
    };

    render();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(render, 250);
    return () => clearInterval(id);
    // The tick reads `rates` (derived from bill.beyPct) fresh each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill.beyPct]);

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Forgone on an idle $2.5M this year
      </span>
      <output
        ref={outputRef}
        data-testid="live-forgone-counter"
        aria-label={`${seedFormatted} forgone so far this year on an illustrative $2.5 million balance`}
        className="text-negative text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl"
      >
        {seedFormatted}
      </output>
      <span className="text-xs text-muted-foreground">
        {stale ? "Estimated at an out-of-date" : "…and counting, at"} {bill.beyPct}%
        (13-week T-bills, {formatAsOf(bill.asOf)} auction) vs {CHECKING_APY_PCT}%
        checking. Illustrative balance.
      </span>
    </div>
  );
}
