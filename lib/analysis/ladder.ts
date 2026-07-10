/**
 * T-bill ladder planning — the pure math behind the Treasury page's ladder
 * builder. Client-safe: bigint cents, decimal-string rates, and types from
 * `lib/rates/types` only (never the server-only `lib/rates` index).
 *
 * ## The allocation model
 *
 * An allocation is an integer percent weight per bill term that always sums
 * to exactly 100 ({@link LadderWeights}). Dollar amounts are derived by
 * `allocate` in lib/money, so the rung amounts sum to the input to the cent
 * no matter how the weights slice it. Moving one rung's weight rebalances the
 * other rungs proportionally ({@link rebalanceWeights}) — the same
 * largest-remainder method, applied to percent points.
 *
 * ## Rung economics
 *
 * The allocated cash is what leaves Operating today: the bill's **purchase
 * price**. Face value is grossed up through the auction's high discount rate
 * on the bank-discount basis (actual/360) — the exact inverse of how
 * `purchaseTBill` prices a bill from face:
 *
 *     face = price / (1 − rate/100 × termDays/360)
 *
 * so "you'll have access to $X at maturity" is the real redemption amount and
 * projected earnings are `face − price`, not a simple-interest approximation.
 * The blended yield is the allocation-weighted average of each auction's
 * investment rate (bond-equivalent yield), which keeps it comparable across
 * terms and to deposit rates.
 *
 * ## The burn guardrail
 *
 * Monthly burn is **gross** operating outflow — external payroll plus vendor
 * payments — averaged over the trailing 90 days ({@link monthlyBurnCents}).
 * Gross rather than net because the guardrail protects the ability to pay
 * obligations if revenue stops; that is what a cash buffer is for. The
 * builder warns when an allocation would leave Operating below
 * {@link BURN_BUFFER_MONTHS}× that figure, and refuses one larger than the
 * Operating balance outright.
 */

import { allocate, divideRounded, money } from "@/lib/money";
import { TERM_DAYS, type JournalEntry } from "@/lib/ledger";
import { addDays } from "@/lib/ledger/calendar";
import { BILL_TERMS, type BillAuction, type BillTerm } from "@/lib/rates/types";

/** Integer percent points per term, summing to exactly 100. */
export type LadderWeights = Readonly<Record<BillTerm, number>>;

/** Non-negative decimal percent strings, e.g. `"3.735"`. */
const PERCENT_RE = /^(\d+)(?:\.(\d+))?$/;

/** Parse a rate into `{ mantissa, scale }` with `rate% = mantissa / 10^scale`. */
function parsePercent(pct: string, label: string): { mantissa: bigint; scale: number } {
  const match = PERCENT_RE.exec(pct.trim());
  if (match === null) {
    throw new SyntaxError(
      `${label} must be a non-negative decimal percent string, got ${JSON.stringify(pct)}`,
    );
  }
  const [, whole, fraction = ""] = match;
  return { mantissa: BigInt(whole + fraction), scale: fraction.length };
}

function assertValidWeights(weights: LadderWeights): void {
  let sum = 0;
  for (const term of BILL_TERMS) {
    const w = weights[term];
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new RangeError(`Weight for ${term} must be a non-negative integer, got ${w}`);
    }
    sum += w;
  }
  if (sum !== 100) {
    throw new RangeError(`Weights must sum to 100, got ${sum}`);
  }
}

/**
 * Set `term`'s weight to `target` (rounded and clamped to [0, 100]) and
 * redistribute the difference across the other terms in proportion to their
 * current weights, largest-remainder so the result is integers summing to
 * exactly 100. When every other term is at zero (nothing to scale), the
 * remainder spreads evenly instead.
 */
export function rebalanceWeights(
  weights: LadderWeights,
  term: BillTerm,
  target: number,
): LadderWeights {
  assertValidWeights(weights);
  if (!Number.isFinite(target)) {
    throw new RangeError(`Target weight must be finite, got ${target}`);
  }
  const clamped = Math.min(100, Math.max(0, Math.round(target)));
  const otherTerms = BILL_TERMS.filter((t) => t !== term);
  const otherWeights = otherTerms.map((t) => weights[t]);
  const pool = 100 - clamped;
  // allocate() is the largest-remainder engine; percent points ride through
  // it as "cents". All-zero others fall back to an even spread.
  const shares = allocate(
    money(BigInt(pool)),
    otherWeights.some((w) => w > 0) ? otherWeights : otherTerms.map(() => 1),
  );
  const next = { [term]: clamped } as Record<BillTerm, number>;
  otherTerms.forEach((t, i) => {
    next[t] = Number(shares[i].cents);
  });
  return next;
}

/**
 * Face value redeemed at maturity for a bill bought at `priceCents`, grossed
 * up through the discount rate (bank-discount basis, actual/360):
 *
 *     face = price × 360×10^k / (360×10^k − mantissa × termDays)
 *
 * computed exactly in bigint with one half-even rounding — the inverse of
 * `purchaseTBill`'s price-from-face, so the two round-trip within a cent.
 */
export function faceFromPrice(
  priceCents: bigint,
  discountRatePct: string,
  termDays: number,
): bigint {
  if (priceCents < 0n) {
    throw new RangeError(`Price must be non-negative, got ${priceCents} cents`);
  }
  if (!Number.isSafeInteger(termDays) || termDays < 1 || termDays > 366) {
    throw new RangeError(`termDays must be an integer in [1, 366], got ${termDays}`);
  }
  const { mantissa, scale } = parsePercent(discountRatePct, "Discount rate");
  // rate/100 × termDays/360 = mantissa×termDays / (360 × 10^(scale+2))
  const basis = 360n * 10n ** BigInt(scale + 2);
  const denominator = basis - mantissa * BigInt(termDays);
  if (denominator <= 0n) {
    throw new RangeError(
      `Discount rate ${discountRatePct}% over ${termDays} days consumes the entire face value`,
    );
  }
  return divideRounded(priceCents * basis, denominator);
}

/** One amount at one rate, for the weighted average. */
export interface YieldPart {
  readonly cents: bigint;
  /** Decimal percent string. */
  readonly ratePct: string;
}

/**
 * Amount-weighted average yield, as a percent string with 3 decimal places
 * (the precision Treasury publishes). Exact bigint: every rate is scaled to
 * a common mantissa, the weighted sum is divided by the total once, half-even.
 */
export function blendedYieldPct(parts: readonly YieldPart[]): string {
  const parsed = parts.map((part) => ({
    cents: part.cents,
    ...parsePercent(part.ratePct, "Rate"),
  }));
  for (const { cents } of parsed) {
    if (cents < 0n) {
      throw new RangeError(`Amounts must be non-negative, got ${cents} cents`);
    }
  }
  const totalCents = parsed.reduce((sum, p) => sum + p.cents, 0n);
  if (totalCents === 0n) {
    throw new RangeError("Cannot blend yields over a zero total amount");
  }
  // Common scale of at least 3 so the output precision exists before the
  // single rounding.
  const scale = Math.max(3, ...parsed.map((p) => p.scale));
  const weightedSum = parsed.reduce(
    (sum, p) => sum + p.cents * p.mantissa * 10n ** BigInt(scale - p.scale),
    0n,
  );
  let blended = divideRounded(weightedSum, totalCents);
  if (scale > 3) blended = divideRounded(blended, 10n ** BigInt(scale - 3));
  return `${blended / 1000n}.${(blended % 1000n).toString().padStart(3, "0")}`;
}

/** One planned purchase: a term, its live quote, and the money outcomes. */
export interface LadderRung {
  readonly term: BillTerm;
  readonly cusip: string;
  /** High discount rate from the term's latest auction, percent string. */
  readonly discountRatePct: string;
  /** Investment rate (bond-equivalent yield) from the auction, for display. */
  readonly investmentRatePct: string;
  readonly weight: number;
  /** Cash leaving Operating today — the purchase price. */
  readonly allocatedCents: bigint;
  /** Redemption value at maturity ({@link faceFromPrice}). */
  readonly faceValueCents: bigint;
  /** `faceValueCents − allocatedCents`. */
  readonly earningsCents: bigint;
  /** `purchaseDate` + the term's nominal days. */
  readonly maturityDate: string;
}

export interface LadderPlan {
  /** Rungs that received money, in maturity order. */
  readonly rungs: readonly LadderRung[];
  /** Always exactly the input amount (or 0n for an empty plan). */
  readonly totalAllocatedCents: bigint;
  readonly totalEarningsCents: bigint;
  /** Weighted average investment rate; null when nothing is allocated. */
  readonly blendedYieldPct: string | null;
}

export interface LadderPlanInput {
  /** Total cash to allocate, integer cents ≥ 0. */
  readonly totalCents: bigint;
  readonly weights: LadderWeights;
  /** Latest auction per term — the live quotes rungs are priced from. */
  readonly auctions: readonly BillAuction[];
  /** ISO date the purchases would happen (maturities count from here). */
  readonly purchaseDate: string;
}

const EMPTY_PLAN: LadderPlan = {
  rungs: [],
  totalAllocatedCents: 0n,
  totalEarningsCents: 0n,
  blendedYieldPct: null,
};

/**
 * Price a full ladder: split `totalCents` across the weights (largest
 * remainder — the rung amounts always sum to exactly `totalCents`), gross
 * each rung up to its face value, and blend the yield. Rungs allocated zero
 * cents are dropped: they buy nothing and would draft a zero transfer.
 */
export function planLadder(input: LadderPlanInput): LadderPlan {
  const { totalCents, weights, auctions, purchaseDate } = input;
  assertValidWeights(weights);
  if (totalCents < 0n) {
    throw new RangeError(`Total must be non-negative, got ${totalCents} cents`);
  }
  if (totalCents === 0n) return EMPTY_PLAN;

  const shares = allocate(
    money(totalCents),
    BILL_TERMS.map((term) => weights[term]),
  );
  const rungs: LadderRung[] = [];
  BILL_TERMS.forEach((term, i) => {
    const allocatedCents = shares[i].cents;
    if (allocatedCents === 0n) return;
    const auction = auctions.find((a) => a.term === term);
    if (auction === undefined) {
      throw new RangeError(`No ${term} auction in the rates bundle`);
    }
    const termDays = TERM_DAYS[term];
    const faceValueCents = faceFromPrice(allocatedCents, auction.highRate, termDays);
    rungs.push({
      term,
      cusip: auction.cusip,
      discountRatePct: auction.highRate,
      investmentRatePct: auction.investmentRate,
      weight: weights[term],
      allocatedCents,
      faceValueCents,
      earningsCents: faceValueCents - allocatedCents,
      maturityDate: addDays(purchaseDate, termDays),
    });
  });
  return {
    rungs,
    totalAllocatedCents: rungs.reduce((sum, r) => sum + r.allocatedCents, 0n),
    totalEarningsCents: rungs.reduce((sum, r) => sum + r.earningsCents, 0n),
    blendedYieldPct: blendedYieldPct(
      rungs.map((r) => ({ cents: r.allocatedCents, ratePct: r.investmentRatePct })),
    ),
  };
}

/**
 * Gross monthly burn from ledger history: external payroll + vendor debits
 * over the trailing 90 days (ending `asOf`, inclusive), divided by 3. Entries
 * outside the window — and inflows of any kind — do not count.
 */
export function monthlyBurnCents(
  entries: readonly JournalEntry[],
  asOf: string,
): bigint {
  const from = addDays(asOf, -89);
  let outflow = 0n;
  for (const entry of entries) {
    if (entry.date < from || entry.date > asOf) continue;
    for (const line of entry.lines) {
      if (
        (line.accountId === "ext:payroll" || line.accountId === "ext:vendors") &&
        line.direction === "debit"
      ) {
        outflow += line.amountCents;
      }
    }
  }
  return divideRounded(outflow, 3n);
}

/** Operating cushion the guardrail defends, in months of gross burn. */
export const BURN_BUFFER_MONTHS = 2n;

export interface LadderGuardrails {
  /** {@link BURN_BUFFER_MONTHS} × monthly burn. */
  readonly bufferCents: bigint;
  /** Operating balance after the allocation (may be negative when exceeded). */
  readonly remainingCents: bigint;
  /** Hard stop: the allocation is larger than the Operating balance. */
  readonly exceedsBalance: boolean;
  /** Warning: the allocation leaves Operating below the burn buffer. */
  readonly breachesBuffer: boolean;
}

/** Evaluate an allocation against the Operating balance and the burn buffer. */
export function ladderGuardrails(
  operatingCents: bigint,
  allocatedCents: bigint,
  burnCents: bigint,
): LadderGuardrails {
  const bufferCents = BURN_BUFFER_MONTHS * burnCents;
  const remainingCents = operatingCents - allocatedCents;
  const exceedsBalance = remainingCents < 0n;
  return {
    bufferCents,
    remainingCents,
    exceedsBalance,
    breachesBuffer: !exceedsBalance && allocatedCents > 0n && remainingCents < bufferCents,
  };
}

// ---------------------------------------------------------------------------
// Preset strategies

export type LadderPresetId = "conservative" | "balanced" | "maximize";

export const LADDER_PRESETS: readonly {
  readonly id: LadderPresetId;
  readonly label: string;
  readonly description: string;
}[] = [
  {
    id: "conservative",
    label: "Conservative",
    description: "Liquidity first — everything inside 17 weeks, weighted short",
  },
  {
    id: "balanced",
    label: "Balanced",
    description: "A classic ladder — even rungs across all six maturities",
  },
  {
    id: "maximize",
    label: "Maximize yield",
    description: "Concentrated in the two highest-yielding terms on today's curve",
  },
];

/** Numeric order of two percent strings, exact (no float parsing). */
function comparePercent(a: string, b: string): number {
  const pa = parsePercent(a, "Rate");
  const pb = parsePercent(b, "Rate");
  const scale = Math.max(pa.scale, pb.scale);
  const ma = pa.mantissa * 10n ** BigInt(scale - pa.scale);
  const mb = pb.mantissa * 10n ** BigInt(scale - pb.scale);
  return ma === mb ? 0 : ma > mb ? 1 : -1;
}

/**
 * The weights a preset animates to. Conservative and Balanced are fixed
 * shapes; Maximize yield reads the live curve and puts 60/40 into the two
 * terms with the highest investment rate (ties resolve to the shorter term —
 * same yield, more liquidity).
 */
export function presetWeights(
  preset: LadderPresetId,
  auctions: readonly BillAuction[],
): LadderWeights {
  switch (preset) {
    case "conservative":
      return {
        "4-week": 40,
        "8-week": 25,
        "13-week": 20,
        "17-week": 15,
        "26-week": 0,
        "52-week": 0,
      };
    case "balanced":
      return {
        "4-week": 17,
        "8-week": 17,
        "13-week": 17,
        "17-week": 17,
        "26-week": 16,
        "52-week": 16,
      };
    case "maximize": {
      const ranked = BILL_TERMS.map((term) => {
        const auction = auctions.find((a) => a.term === term);
        if (auction === undefined) {
          throw new RangeError(`No ${term} auction in the rates bundle`);
        }
        return { term, rate: auction.investmentRate };
      })
        // Stable sort: rate descending; BILL_TERMS order (shortest first)
        // breaks ties toward liquidity.
        .sort((a, b) => comparePercent(b.rate, a.rate));
      const weights = Object.fromEntries(BILL_TERMS.map((t) => [t, 0])) as Record<
        BillTerm,
        number
      >;
      weights[ranked[0].term] = 60;
      weights[ranked[1].term] = 40;
      return weights;
    }
  }
}
