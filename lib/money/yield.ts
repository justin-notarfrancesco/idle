/**
 * Yield math for money-market instruments.
 *
 * Rates enter and leave as decimal percent strings (`"4.33"` = 4.33%), per
 * ARCHITECTURE.md §1 — decimal.js is used here, at the edge, and Decimal
 * values never leak out. Anything that touches an actual amount of money
 * stays in pure bigint cents.
 */

import Decimal from "decimal.js";
import {
  DEFAULT_ROUNDING,
  divideRounded,
  money,
  type Money,
  type RoundingMode,
} from "./money";

/**
 * Local Decimal configuration so we never mutate the shared decimal.js
 * global. 34 significant digits is far beyond what 3–4 published decimal
 * places of a rate can distinguish.
 */
const Dec = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });

/** Percent strings: optional sign, digits, optional decimal fraction. */
const PERCENT_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

function parsePercent(pct: string, label: string): InstanceType<typeof Dec> {
  if (!PERCENT_RE.test(pct.trim())) {
    throw new SyntaxError(`${label} must be a decimal percent string, got ${JSON.stringify(pct)}`);
  }
  return new Dec(pct.trim());
}

export interface BondEquivalentYieldOptions {
  /**
   * Days in the coupon year used to annualize: 365, or 366 when the year
   * following the bill's issue date contains February 29 (Treasury's rule,
   * 31 CFR 356 appendix B). Defaults to 365.
   */
  readonly daysInYear?: 365 | 366;
  /** Decimal places in the returned percent string. Treasury publishes 3. */
  readonly decimalPlaces?: number;
}

/**
 * Bond-equivalent yield (Treasury "investment rate" / coupon equivalent
 * yield) from a T-bill discount rate.
 *
 * Day-count conventions: the **discount rate is actual/360** (bank discount
 * basis — that is what makes it understate the true yield) and the
 * **bond-equivalent yield is actual/365** (actual/366 when the year after
 * issue contains a leap day), so the result is comparable to coupon
 * securities.
 *
 * For bills with six months or less to maturity (t ≤ y/2), the closed form:
 *
 *     BEY = (y × d) / (360 − d × t)
 *
 * where d = discount rate as a decimal, t = days to maturity, y = 365 or 366.
 *
 * For longer bills (only the 52-week bill in practice) simple annualization
 * can't be compared to a semiannual-coupon bond, so per 31 CFR 356 appendix B
 * the yield i solves a compounding equation on the price P = 100(1 − d·t/360):
 *
 *     P × (1 + i·(t − y/2)/y) × (1 + i/2) = 100
 *
 * i.e. one full half-year of compounding plus simple interest for the stub,
 * solved as a quadratic (positive root).
 *
 * Verified against published auction results — see yield.test.ts for the
 * golden values and their source.
 */
export function bondEquivalentYield(
  discountRatePct: string,
  daysToMaturity: number,
  options: BondEquivalentYieldOptions = {},
): string {
  const { daysInYear = 365, decimalPlaces = 3 } = options;
  if (!Number.isSafeInteger(daysToMaturity) || daysToMaturity < 1 || daysToMaturity > 366) {
    throw new RangeError(`daysToMaturity must be an integer in [1, 366], got ${daysToMaturity}`);
  }
  const d = parsePercent(discountRatePct, "Discount rate").div(100);
  if (d.isNegative() || d.mul(daysToMaturity).gte(360)) {
    throw new RangeError(
      `Discount rate ${discountRatePct}% is outside (0, 360/t) — the bill price would be zero or negative`,
    );
  }
  const t = new Dec(daysToMaturity);
  const y = new Dec(daysInYear);

  if (t.lte(y.div(2))) {
    // BEY = y·d / (360 − d·t)
    const bey = y.mul(d).div(new Dec(360).minus(d.mul(t)));
    return bey.mul(100).toFixed(decimalPlaces);
  }

  // P(1 + r·i)(1 + i/2) = 100 with r = (t − y/2)/y expands to
  // (r/2)·i² + (r + 1/2)·i + (1 − 100/P) = 0; take the positive root.
  const price = new Dec(100).mul(new Dec(1).minus(d.mul(t).div(360)));
  const r = t.minus(y.div(2)).div(y);
  const b = r.plus("0.5");
  const c = new Dec(1).minus(new Dec(100).div(price));
  const i = b.neg().plus(b.pow(2).minus(r.mul(2).mul(c)).sqrt()).div(r);
  return i.mul(100).toFixed(decimalPlaces);
}

/**
 * Simple (non-compounding) interest accrued on a principal over a number of
 * days:
 *
 *     interest = principal × (rate / 100) × days / basis
 *
 * Day-count convention is explicit via `basis`:
 * - `360` — actual/360, the money-market convention (T-bill discounting,
 *   commercial paper, most repo).
 * - `365` — actual/365 (fixed), typical for bank deposit products. Default.
 *
 * Computed exactly in bigint (the rate's decimal digits become a scaled
 * integer); only the final reduction to whole cents rounds, half-even by
 * default.
 */
export function accrueSimpleInterest(
  principal: Money,
  annualRatePct: string,
  days: number,
  basis: 360 | 365 = 365,
  mode: RoundingMode = DEFAULT_ROUNDING,
): Money {
  if (!Number.isSafeInteger(days) || days < 0) {
    throw new RangeError(`days must be a non-negative integer, got ${days}`);
  }
  const match = PERCENT_RE.exec(annualRatePct.trim());
  if (!match) {
    throw new SyntaxError(
      `Rate must be a decimal percent string, got ${JSON.stringify(annualRatePct)}`,
    );
  }
  const [, sign, whole, fraction = ""] = match;
  const mantissa = BigInt(whole + fraction); // rate% × 10^fraction.length
  const numerator = principal.cents * mantissa * BigInt(days);
  const denominator = 10n ** BigInt(fraction.length) * 100n * BigInt(basis);
  const cents = divideRounded(numerator, denominator, mode);
  return money(sign ? -cents : cents, principal.currency);
}

/**
 * APR → APY for a nominal annual rate compounded `periodsPerYear` times:
 *
 *     APY = (1 + APR/n)^n − 1
 *
 * e.g. `aprToApy("5.00", 12)` → `"5.1162"` (monthly compounding). No day
 * count is involved — compounding is defined by period count, not calendar
 * days; pick n = 365 for daily compounding on an actual/365 product.
 */
export function aprToApy(
  aprPct: string,
  periodsPerYear: number,
  decimalPlaces = 4,
): string {
  assertPeriods(periodsPerYear);
  const apr = parsePercent(aprPct, "APR").div(100);
  const apy = new Dec(1).plus(apr.div(periodsPerYear)).pow(periodsPerYear).minus(1);
  return apy.mul(100).toFixed(decimalPlaces);
}

/**
 * APY → APR, the inverse of `aprToApy`:
 *
 *     APR = n × ((1 + APY)^(1/n) − 1)
 *
 * The effective rate must be > −100% (a deposit cannot lose more than
 * everything).
 */
export function apyToApr(
  apyPct: string,
  periodsPerYear: number,
  decimalPlaces = 4,
): string {
  assertPeriods(periodsPerYear);
  const apy = parsePercent(apyPct, "APY").div(100);
  if (apy.lte(-1)) {
    throw new RangeError(`APY must be greater than -100%, got ${apyPct}%`);
  }
  const apr = new Dec(1).plus(apy).pow(new Dec(1).div(periodsPerYear)).minus(1).mul(periodsPerYear);
  return apr.mul(100).toFixed(decimalPlaces);
}

function assertPeriods(periodsPerYear: number): void {
  if (!Number.isSafeInteger(periodsPerYear) || periodsPerYear < 1) {
    throw new RangeError(`periodsPerYear must be a positive integer, got ${periodsPerYear}`);
  }
}
