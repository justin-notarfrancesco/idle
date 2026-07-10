/**
 * The opportunity-cost engine: what idle checking cash would have earned in
 * 13-week Treasury bills instead of sitting at a checking rate.
 *
 * Every number this module produces is built on stated assumptions — they are
 * documented here and repeated, in plain language, in the dashboard's "how is
 * this calculated?" popover. If the two ever disagree, this file wins and the
 * popover is a bug.
 *
 * ## Assumptions
 *
 * 1. **"Idle cash" is the Operating Checking balance.** Payroll is excluded —
 *    that cash is committed, not idle. Money already in the money market or
 *    T-bills is excluded — it is not idle by definition.
 * 2. **The alternative is the most recent 13-week T-bill auction.** Its high
 *    discount rate (bank-discount, actual/360) is converted to a
 *    bond-equivalent yield (actual/365) via `bondEquivalentYield` in
 *    lib/money/yield so it is comparable to deposit rates. For the 13-week
 *    bill this matches the "investment rate" Treasury publishes with the
 *    auction result.
 * 3. **Checking earns 0.01% APY** ({@link CHECKING_APY_PCT}) — the classic
 *    large-bank corporate checking rate. At one basis point, compounding is
 *    sub-cent noise on any horizon we show, so it is treated as a simple
 *    annual rate.
 * 4. **Simple interest, actual/365, no compounding.** Each calendar day
 *    contributes `balance × (BEY − APY) / 100 / 365`. This understates the
 *    true cost slightly (reinvested bills would compound ~quarterly) — we
 *    round in the direction of modesty.
 * 5. **Cash is assumed rollable at the quoted yield on any day**, ignoring
 *    the weekly auction cadence and T+1 settlement. Over month-plus windows
 *    the cadence washes out.
 * 6. **Days before the ledger's history begins count zero.** We don't invent
 *    balances we can't see.
 *
 * All arithmetic is exact bigint cents (ARCHITECTURE.md §1): each interest
 * leg is computed as one exact product and rounded to whole cents once,
 * half-even. The two legs are reported separately and the "lost" figure is
 * their difference, so the popover can show working that reproduces the
 * number to the cent.
 */

import { accrueSimpleInterest, bondEquivalentYield, divideRounded, money } from "@/lib/money";
import { addDays, daysBetween } from "@/lib/ledger/calendar";
import type { BillAuction } from "@/lib/rates/types";

/**
 * The checking-account yield assumption: 0.01% APY, the standard big-bank
 * corporate checking rate (assumption 3 above).
 */
export const CHECKING_APY_PCT = "0.01";

/** The pair of yields the comparison runs on, decimal percent strings. */
export interface OpportunityRates {
  /** 13-week bill bond-equivalent yield, actual/365 (assumption 2). */
  readonly billYieldPct: string;
  /** Checking yield, normally {@link CHECKING_APY_PCT} (assumption 3). */
  readonly checkingYieldPct: string;
}

/** The 13-week bill yield and the provenance the UI shows next to it. */
export interface BillYield {
  /** Bond-equivalent yield, decimal percent string (e.g. `"3.823"`). */
  readonly beyPct: string;
  /** The auction's high discount rate the BEY was derived from. */
  readonly discountRatePct: string;
  readonly cusip: string;
  /** Auction date — the yield's observation date. */
  readonly asOf: string;
}

/**
 * Derive the comparison yield from the most recent 13-week auction in the
 * rates bundle: BEY over the bill's actual issue→maturity day count, using a
 * 366-day coupon year when the year following issue contains February 29
 * (Treasury's rule, 31 CFR 356 appendix B).
 */
export function thirteenWeekBillYield(auctions: readonly BillAuction[]): BillYield {
  const auction = auctions.find((a) => a.term === "13-week");
  if (auction === undefined) {
    throw new RangeError("No 13-week auction in the rates bundle");
  }
  const days = daysBetween(auction.issueDate, auction.maturityDate);
  return {
    beyPct: bondEquivalentYield(auction.highRate, days, {
      daysInYear: couponYearContainsLeapDay(auction.issueDate) ? 366 : 365,
    }),
    discountRatePct: auction.highRate,
    cusip: auction.cusip,
    asOf: auction.asOf,
  };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** True when (issueDate, issueDate + 365] contains a February 29. */
function couponYearContainsLeapDay(issueDate: string): boolean {
  const end = addDays(issueDate, 365);
  for (let year = Number(issueDate.slice(0, 4)); year <= Number(end.slice(0, 4)); year++) {
    if (!isLeapYear(year)) continue;
    const feb29 = `${year}-02-29`;
    if (feb29 > issueDate && feb29 <= end) return true;
  }
  return false;
}

/** An inclusive ISO-date window. `from > to` is a valid empty window. */
export interface DateWindow {
  readonly from: string;
  readonly to: string;
}

/** The 1st of `today`'s month through `today`, inclusive. */
export function monthToDateWindow(today: string): DateWindow {
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

/** The 365 days ending at `today`, inclusive. */
export function trailingYearWindow(today: string): DateWindow {
  return { from: addDays(today, -364), to: today };
}

/** One day's closing balance of the account under analysis. */
export interface DailyBalance {
  /** ISO `YYYY-MM-DD`. */
  readonly date: string;
  readonly cents: bigint;
}

/** The result of a window computation, with the working shown. */
export interface YieldLost {
  /** {@link billInterestCents} − {@link checkingInterestCents}. */
  readonly lostCents: bigint;
  /** What the balances would have earned at the bill yield. */
  readonly billInterestCents: bigint;
  /** What they earn at the checking yield. */
  readonly checkingInterestCents: bigint;
  /**
   * Σ (daily balance) over the window, in cent-days — the exact base both
   * interest legs were computed from.
   */
  readonly balanceCentDays: bigint;
  /** Window days that had a (non-zero) balance to accrue on. */
  readonly daysWithBalance: number;
  readonly window: DateWindow;
}

/**
 * Yield lost over `window`, per assumption 4:
 *
 *     lost = Σ_days balance_d × (BEY − APY) / 100 / 365
 *
 * computed as two exact legs on the summed cent-days, each rounded to whole
 * cents once (half-even). Window days absent from `balances` contribute zero
 * (assumption 6). Negative balances are rejected — the ledger cannot
 * overdraw, so one here means the caller built the series wrong.
 */
export function yieldLost(
  balances: readonly DailyBalance[],
  rates: OpportunityRates,
  window: DateWindow,
): YieldLost {
  const byDate = new Map<string, bigint>();
  for (const balance of balances) {
    if (balance.cents < 0n) {
      throw new RangeError(`Negative balance on ${balance.date}: ${balance.cents} cents`);
    }
    byDate.set(balance.date, balance.cents);
  }

  let balanceCentDays = 0n;
  let daysWithBalance = 0;
  for (let d = window.from; d <= window.to; d = addDays(d, 1)) {
    const cents = byDate.get(d) ?? 0n;
    balanceCentDays += cents;
    if (cents > 0n) daysWithBalance += 1;
  }

  // Each leg: centDays × rate% / 365 — i.e. one day of simple interest on
  // the summed balance, which is algebraically Σ (one day on each balance)
  // with a single rounding instead of one per day.
  const base = money(balanceCentDays);
  const billInterestCents = accrueSimpleInterest(base, rates.billYieldPct, 1, 365).cents;
  const checkingInterestCents = accrueSimpleInterest(base, rates.checkingYieldPct, 1, 365).cents;
  return {
    lostCents: billInterestCents - checkingInterestCents,
    billInterestCents,
    checkingInterestCents,
    balanceCentDays,
    daysWithBalance,
    window,
  };
}

/**
 * Yield lost on a static balance over one full year (365 days), for the
 * "what's YOUR number?" widget. Exact: `balance × rate% ` per leg is a whole
 * product before the single rounding.
 */
export function annualizedYieldLost(balanceCents: bigint, rates: OpportunityRates): bigint {
  if (balanceCents < 0n) {
    throw new RangeError(`Balance must be non-negative, got ${balanceCents} cents`);
  }
  const base = money(balanceCents);
  return (
    accrueSimpleInterest(base, rates.billYieldPct, 365, 365).cents -
    accrueSimpleInterest(base, rates.checkingYieldPct, 365, 365).cents
  );
}

/** Percent strings: optional sign not allowed here — yields are non-negative. */
const PERCENT_RE = /^(\d+)(?:\.(\d+))?$/;

/**
 * Interest in whole cents accrued on `cents` at `ratePct` over `elapsedMs`
 * of a 365-day year, rounded half-even:
 *
 *     cents × rate/100 × elapsedMs / (365 × 86 400 000)
 *
 * Exact bigint throughout, so recomputing from total elapsed time at every
 * tick can never drift: the value at t is a pure function of t.
 */
function interestOverMs(cents: bigint, ratePct: string, elapsedMs: number): bigint {
  const match = PERCENT_RE.exec(ratePct.trim());
  if (match === null) {
    throw new SyntaxError(`Rate must be a non-negative decimal percent string, got ${JSON.stringify(ratePct)}`);
  }
  const [, whole, fraction = ""] = match;
  const mantissa = BigInt(whole + fraction); // rate% × 10^fraction.length
  const numerator = cents * mantissa * BigInt(elapsedMs);
  const denominator = 10n ** BigInt(fraction.length) * 100n * 365n * 86_400_000n;
  return divideRounded(numerator, denominator);
}

/**
 * Yield lost on a static balance over `elapsedMs` — the live-ticker
 * primitive. The dashboard counter calls this with (now − ET midnight) each
 * frame and adds it to the month-to-date figure through yesterday, so the
 * displayed number is always the half-even rounding of the true accrual —
 * no incremental additions, no accumulated error (see the drift test).
 */
export function accrualOverMs(
  balanceCents: bigint,
  rates: OpportunityRates,
  elapsedMs: number,
): bigint {
  if (balanceCents < 0n) {
    throw new RangeError(`Balance must be non-negative, got ${balanceCents} cents`);
  }
  if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0) {
    throw new RangeError(`elapsedMs must be a non-negative integer, got ${elapsedMs}`);
  }
  return (
    interestOverMs(balanceCents, rates.billYieldPct, elapsedMs) -
    interestOverMs(balanceCents, rates.checkingYieldPct, elapsedMs)
  );
}
