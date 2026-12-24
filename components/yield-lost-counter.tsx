"use client";

/**
 * The yield-lost counter — the emotional core of the dashboard.
 *
 * The month-to-date figure is anchored to full days through yesterday
 * (computed once from the ledger) plus today's accrual, recomputed every
 * 250ms as a pure function of (now − ET midnight) via `accrualOverMs`.
 * Recomputing from total elapsed time is what makes the ticker honest: the
 * displayed number is always the rounding of the true accrual, so it can
 * never drift, and at real rates it visibly ticks — a $2M balance at ~4%
 * gains a cent every few seconds. No easing, no fake precision: the number
 * moves exactly when a cent of real yield has been forgone.
 *
 * Every assumption behind the number is stated in the "how is this
 * calculated?" popover; the authoritative list lives in
 * lib/analysis/opportunity-cost.ts. If the page stays open past midnight ET
 * the accrual keeps running on today's balance until the next remount —
 * off by at most one day's re-anchoring, corrected on any navigation.
 */

import { useEffect, useState } from "react";
import { CircleHelpIcon } from "lucide-react";
import { MoneyText } from "@/components/money-text";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CHECKING_APY_PCT,
  accrualOverMs,
  type BillYield,
  type OpportunityRates,
} from "@/lib/analysis";
import { formatAsOf } from "@/components/as-of";
import { formatMoney, money } from "@/lib/money";
import { isBillStale } from "@/lib/rates/freshness";

const TICK_MS = 250;

export interface YieldLostCounterProps {
  /** Yield lost over this month's full days through yesterday ET. */
  mtdBaseCents: bigint;
  /** Yield lost over the trailing year's full days through yesterday ET. */
  trailingYearBaseCents: bigint;
  /** Today's Operating Checking balance — what the live accrual runs on. */
  balanceCents: bigint;
  /** Epoch ms of ET midnight today — the live accrual's anchor. */
  dayStartMs: number;
  rates: OpportunityRates;
  /** Provenance of the bill yield, for the popover. */
  bill: BillYield;
  /**
   * What the idle balance is, for the popover ("Operating Checking" in the
   * demo, "Connected checking & savings" on real balances).
   */
  idleLabel?: string;
  /** The popover's assumption bullets; defaults to the demo-ledger set. */
  assumptionNotes?: readonly string[];
}

/** The demo ledger's assumption bullets — the historical default copy. */
const DEMO_ASSUMPTION_NOTES: readonly string[] = [
  "Simple interest, actual/365, no compounding — this slightly understates the true cost.",
  "Payroll, money-market, and T-bill balances are excluded — only checking cash counts as idle.",
  "Past days use each day's closing balance; today accrues live from midnight ET on today's balance.",
  "Days before this demo's ledger history count as zero.",
];

export function YieldLostCounter({
  mtdBaseCents,
  trailingYearBaseCents,
  balanceCents,
  dayStartMs,
  rates,
  bill,
  idleLabel = "Operating Checking",
  assumptionNotes = DEMO_ASSUMPTION_NOTES,
}: YieldLostCounterProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  // Pure function of elapsed time — see the module comment and drift test.
  const liveCents = accrualOverMs(balanceCents, rates, Math.max(0, nowMs - dayStartMs));

  const billStale = isBillStale("13-week", bill.asOf, new Date(nowMs));

  return (
    <div className="flex flex-col gap-1">
      <div
        className="text-[1.75rem]/9 font-semibold tracking-tight tabular-nums"
        data-testid="yield-lost-mtd"
        aria-live="off"
      >
        <MoneyText cents={mtdBaseCents + liveCents} />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          so far this month ·{" "}
          <MoneyText
            cents={trailingYearBaseCents + liveCents}
            compact
            className="text-current"
          />{" "}
          over the trailing 12 months
          {billStale && ` · at an out-of-date rate (${formatAsOf(bill.asOf)} auction)`}
        </p>
        <HowCalculated
          balanceCents={balanceCents}
          bill={bill}
          billStale={billStale}
          idleLabel={idleLabel}
          notes={assumptionNotes}
        />
      </div>
    </div>
  );
}

/** The credibility move: the math, its inputs, and its assumptions, on demand. */
function HowCalculated({
  balanceCents,
  bill,
  billStale,
  idleLabel,
  notes,
}: {
  balanceCents: bigint;
  bill: BillYield;
  billStale: boolean;
  idleLabel: string;
  notes: readonly string[];
}) {
  return (
    <Popover>
      <PopoverTrigger className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground underline decoration-border decoration-dotted underline-offset-4 hover:text-foreground">
        <CircleHelpIcon aria-hidden className="size-3.5" />
        How is this calculated?
      </PopoverTrigger>
      <PopoverContent className="w-80 text-xs" align="end">
        <div className="flex flex-col gap-3">
          <p className="font-medium text-sm">How is this calculated?</p>
          <p className="rounded-md bg-muted px-2.5 py-2 font-mono text-[11px]">
            each day: balance × ({bill.beyPct}% − {CHECKING_APY_PCT}%) ÷ 365
          </p>
          <dl className="flex flex-col gap-1.5">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Idle cash</dt>
              <dd className="text-right">
                {idleLabel}, {formatMoney(money(balanceCents))} today
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Could earn</dt>
              <dd className="text-right">
                {bill.beyPct}% — 13-week T-bill, {formatAsOf(bill.asOf)} auction
                {billStale && " (out of date)"}
                ({bill.discountRatePct}% discount → bond-equivalent)
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Earns instead</dt>
              <dd className="text-right">{CHECKING_APY_PCT}% APY — typical corporate checking</dd>
            </div>
          </dl>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-muted-foreground">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}
