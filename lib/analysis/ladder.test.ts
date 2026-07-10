import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { journalEntry } from "@/lib/ledger/journal";
import { purchaseTBill, TERM_DAYS } from "@/lib/ledger";
import type { JournalEntry } from "@/lib/ledger";
import { BILL_TERMS, type BillAuction, type BillTerm } from "@/lib/rates/types";
// Import through the barrel so the public surface is what's under test.
import {
  BURN_BUFFER_MONTHS,
  blendedYieldPct,
  faceFromPrice,
  ladderGuardrails,
  monthlyBurnCents,
  planLadder,
  presetWeights,
  rebalanceWeights,
  type LadderWeights,
} from "./index";

/** The real auctions from the checked-in snapshot (July 2026). */
const AUCTIONS: readonly BillAuction[] = [
  { term: "4-week", cusip: "912797UT2", asOf: "2026-07-09", issueDate: "2026-07-14", maturityDate: "2026-08-11", highRate: "3.63", investmentRate: "3.691" },
  { term: "8-week", cusip: "912797VB0", asOf: "2026-07-09", issueDate: "2026-07-14", maturityDate: "2026-09-08", highRate: "3.635", investmentRate: "3.706" },
  { term: "13-week", cusip: "912797UJ4", asOf: "2026-07-06", issueDate: "2026-07-09", maturityDate: "2026-10-08", highRate: "3.735", investmentRate: "3.823" },
  { term: "17-week", cusip: "912797VW4", asOf: "2026-07-08", issueDate: "2026-07-14", maturityDate: "2026-11-10", highRate: "3.79", investmentRate: "3.891" },
  { term: "26-week", cusip: "912797VS3", asOf: "2026-07-06", issueDate: "2026-07-09", maturityDate: "2027-01-07", highRate: "3.83", investmentRate: "3.96" },
  { term: "52-week", cusip: "912797VQ7", asOf: "2026-07-07", issueDate: "2026-07-09", maturityDate: "2027-07-08", highRate: "3.86", investmentRate: "4.032" },
];

function weightsOf(values: readonly number[]): LadderWeights {
  return Object.fromEntries(BILL_TERMS.map((t, i) => [t, values[i]])) as Record<
    BillTerm,
    number
  >;
}

const BALANCED = weightsOf([17, 17, 17, 17, 16, 16]);

/** Arbitrary valid weights: non-negative integers summing to exactly 100. */
const weightsArb: fc.Arbitrary<LadderWeights> = fc
  .array(fc.integer({ min: 0, max: 100 }), { minLength: 6, maxLength: 6 })
  .map((raw) => {
    // Normalize by cascading remainder so the sum is exactly 100.
    const total = raw.reduce((a, b) => a + b, 0);
    if (total === 0) return weightsOf([100, 0, 0, 0, 0, 0]);
    let left = 100;
    let rawLeft = total;
    const scaled = raw.map((w) => {
      const share = rawLeft === 0 ? 0 : Math.round((w * left) / rawLeft);
      left -= share;
      rawLeft -= w;
      return share;
    });
    return weightsOf(scaled);
  });

const totalCentsArb = fc.bigInt({ min: 0n, max: 10n ** 13n }); // up to $100B

const sumOf = (weights: LadderWeights): number =>
  BILL_TERMS.reduce((sum, t) => sum + weights[t], 0);

describe("rebalanceWeights", () => {
  it("keeps the sum at exactly 100 with no negative rungs, for any move", () => {
    fc.assert(
      fc.property(
        weightsArb,
        fc.constantFrom(...BILL_TERMS),
        fc.double({ min: -50, max: 150, noNaN: true }),
        (weights, term, target) => {
          const next = rebalanceWeights(weights, term, target);
          expect(sumOf(next)).toBe(100);
          for (const t of BILL_TERMS) {
            expect(next[t]).toBeGreaterThanOrEqual(0);
            expect(Number.isSafeInteger(next[t])).toBe(true);
          }
          expect(next[term]).toBe(Math.min(100, Math.max(0, Math.round(target))));
        },
      ),
    );
  });

  it("redistributes proportionally to the other rungs' current weights", () => {
    // 13-week drops 60 → 20; the freed 40 points join the others' pool
    // (40 total → 80), scaled 2×: 20/10/10 → 40/20/20.
    const next = rebalanceWeights(
      weightsOf([20, 10, 60, 10, 0, 0]),
      "13-week",
      20,
    );
    expect(next).toEqual(weightsOf([40, 20, 20, 20, 0, 0]));
  });

  it("spreads evenly when every other rung is at zero", () => {
    const next = rebalanceWeights(weightsOf([100, 0, 0, 0, 0, 0]), "4-week", 60);
    expect(next).toEqual(weightsOf([60, 8, 8, 8, 8, 8]));
  });

  it("zero-weight rungs stay at zero when others can absorb the change", () => {
    const next = rebalanceWeights(weightsOf([50, 50, 0, 0, 0, 0]), "4-week", 20);
    expect(next).toEqual(weightsOf([20, 80, 0, 0, 0, 0]));
  });

  it("rounds and clamps the target", () => {
    expect(rebalanceWeights(BALANCED, "4-week", 150)["4-week"]).toBe(100);
    expect(rebalanceWeights(BALANCED, "4-week", -3)["4-week"]).toBe(0);
    expect(rebalanceWeights(BALANCED, "4-week", 24.6)["4-week"]).toBe(25);
  });

  it("rejects a non-finite target and invalid input weights", () => {
    expect(() => rebalanceWeights(BALANCED, "4-week", Number.NaN)).toThrow(RangeError);
    expect(() => rebalanceWeights(weightsOf([50, 50, 50, 0, 0, 0]), "4-week", 10)).toThrow(
      /sum to 100/,
    );
    expect(() => rebalanceWeights(weightsOf([101, -1, 0, 0, 0, 0]), "4-week", 10)).toThrow(
      /non-negative integer/,
    );
  });
});

describe("faceFromPrice", () => {
  it("is the exact inverse of purchaseTBill's pricing, within a cent", () => {
    // Both directions round half-even once, so a round-trip can disagree by
    // at most one cent on the price.
    fc.assert(
      fc.property(
        fc.bigInt({ min: 100_00n, max: 10n ** 12n }),
        fc.constantFrom(...AUCTIONS),
        (priceCents, auction) => {
          const face = faceFromPrice(priceCents, auction.highRate, TERM_DAYS[auction.term]);
          const position = purchaseTBill({
            id: "tb:test",
            faceValueCents: face,
            purchaseDate: "2026-07-10",
            quote: auction,
          });
          const diff = position.purchasePriceCents - priceCents;
          expect(diff <= 1n && diff >= -1n).toBe(true);
        },
      ),
    );
  });

  it("grosses up a known quote to the golden face value", () => {
    // 13-week at 3.735% discount, 91 days:
    //   factor = 1 − 0.03735 × 91/360 = 1 − 0.009441375 = 0.990558625
    //   $1,000,000 / factor = $1,009,531.2358… → half-even → $1,009,531.24
    expect(faceFromPrice(100_000_000n, "3.735", 91)).toBe(100_953_124n);
  });

  it("returns zero for a zero price and handles a whole-number rate", () => {
    expect(faceFromPrice(0n, "3.735", 91)).toBe(0n);
    // 4% over 360 days: factor = 0.96; $960,000 / 0.96 = $1,000,000 exactly.
    expect(faceFromPrice(96_000_000n, "4", 360)).toBe(100_000_000n);
  });

  it("rejects bad inputs", () => {
    expect(() => faceFromPrice(-1n, "3.735", 91)).toThrow(/non-negative/);
    expect(() => faceFromPrice(100n, "3.735", 0)).toThrow(/\[1, 366\]/);
    expect(() => faceFromPrice(100n, "3.735", 367)).toThrow(/\[1, 366\]/);
    expect(() => faceFromPrice(100n, "3.735", 91.5)).toThrow(RangeError);
    expect(() => faceFromPrice(100n, "-1", 91)).toThrow(SyntaxError);
    expect(() => faceFromPrice(100n, "banana", 91)).toThrow(SyntaxError);
    // 100% discount over 360 days prices the bill at zero.
    expect(() => faceFromPrice(100n, "100", 360)).toThrow(/entire face value/);
  });
});

describe("blendedYieldPct", () => {
  it("reproduces golden values, hand-computed", () => {
    // A single part is its own rate.
    expect(blendedYieldPct([{ cents: 100n, ratePct: "4.000" }])).toBe("4.000");
    // An even split lands exactly between.
    expect(
      blendedYieldPct([
        { cents: 500n, ratePct: "4.000" },
        { cents: 500n, ratePct: "5.000" },
      ]),
    ).toBe("4.500");
    // 3/4 at 3.691, 1/4 at 4.032 → 3.691×0.75 + 4.032×0.25 = 3.77625 → half-even → 3.776
    expect(
      blendedYieldPct([
        { cents: 750n, ratePct: "3.691" },
        { cents: 250n, ratePct: "4.032" },
      ]),
    ).toBe("3.776");
    // Differing rate precisions normalize before the single rounding:
    // (100×3.6 + 200×3.75) / 300 = 3.700
    expect(
      blendedYieldPct([
        { cents: 100n, ratePct: "3.6" },
        { cents: 200n, ratePct: "3.75" },
      ]),
    ).toBe("3.700");
    // Higher-than-output precision rounds half-even to 3 dp.
    expect(blendedYieldPct([{ cents: 100n, ratePct: "4.00005" }])).toBe("4.000");
    // Zero-amount parts contribute nothing.
    expect(
      blendedYieldPct([
        { cents: 0n, ratePct: "9.999" },
        { cents: 100n, ratePct: "4.000" },
      ]),
    ).toBe("4.000");
  });

  it("is bounded by the minimum and maximum rate", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            cents: fc.bigInt({ min: 0n, max: 10n ** 12n }),
            ratePct: fc.constantFrom("3.63", "3.735", "3.86", "4.032", "0.01"),
          }),
          { minLength: 1, maxLength: 6 },
        ).filter((parts) => parts.some((p) => p.cents > 0n)),
        (parts) => {
          const blended = Number(blendedYieldPct(parts));
          const rates = parts.filter((p) => p.cents > 0n).map((p) => Number(p.ratePct));
          expect(blended).toBeGreaterThanOrEqual(Math.min(...rates) - 0.001);
          expect(blended).toBeLessThanOrEqual(Math.max(...rates) + 0.001);
        },
      ),
    );
  });

  it("rejects zero totals, negative amounts, and malformed rates", () => {
    expect(() => blendedYieldPct([])).toThrow(/zero total/);
    expect(() => blendedYieldPct([{ cents: 0n, ratePct: "4.000" }])).toThrow(/zero total/);
    expect(() => blendedYieldPct([{ cents: -1n, ratePct: "4.000" }])).toThrow(/non-negative/);
    expect(() => blendedYieldPct([{ cents: 1n, ratePct: "4%" }])).toThrow(SyntaxError);
  });
});

describe("planLadder", () => {
  it("always allocates exactly the input with no negative rungs", () => {
    fc.assert(
      fc.property(totalCentsArb, weightsArb, (totalCents, weights) => {
        const plan = planLadder({
          totalCents,
          weights,
          auctions: AUCTIONS,
          purchaseDate: "2026-07-10",
        });
        const sum = plan.rungs.reduce((acc, r) => acc + r.allocatedCents, 0n);
        expect(sum).toBe(totalCents);
        expect(plan.totalAllocatedCents).toBe(totalCents);
        for (const rung of plan.rungs) {
          expect(rung.allocatedCents > 0n).toBe(true);
          expect(rung.earningsCents >= 0n).toBe(true);
          expect(rung.faceValueCents).toBe(rung.allocatedCents + rung.earningsCents);
        }
        expect(plan.totalEarningsCents).toBe(
          plan.rungs.reduce((acc, r) => acc + r.earningsCents, 0n),
        );
      }),
    );
  });

  it("builds the balanced ladder from the snapshot auctions (golden)", () => {
    const plan = planLadder({
      totalCents: 200_000_000n, // $2,000,000
      weights: BALANCED,
      auctions: AUCTIONS,
      purchaseDate: "2026-07-10",
    });
    expect(plan.rungs).toHaveLength(6);
    // allocate() hands the two leftover cents of $2M × 17/100 to the largest
    // remainders; every rung is exactly $340k or $320k here.
    expect(plan.rungs.map((r) => r.allocatedCents)).toEqual([
      34_000_000n,
      34_000_000n,
      34_000_000n,
      34_000_000n,
      32_000_000n,
      32_000_000n,
    ]);
    // Maturities: purchase + nominal term days.
    expect(plan.rungs.map((r) => r.maturityDate)).toEqual([
      "2026-08-07", // +28
      "2026-09-04", // +56
      "2026-10-09", // +91
      "2026-11-06", // +119
      "2027-01-08", // +182
      "2027-07-09", // +364
    ]);
    // Blended yield: Σ(weight × investment rate), weights 17/17/17/17/16/16:
    //   (17×3.691 + 17×3.706 + 17×3.823 + 17×3.891 + 16×3.96 + 16×4.032)/100
    //   = (62.747 + 63.002 + 64.991 + 66.147 + 63.36 + 64.512)/100 = 3.84759 → 3.848
    expect(plan.blendedYieldPct).toBe("3.848");
    // Earnings: face − price per rung, e.g. 4-week $340,000 at 3.63%/28d:
    //   face = 340000 / (1 − 0.0363 × 28/360) = 340000 / 0.997176 = $340,962.65
    //   → $962.65 earned.
    expect(plan.rungs[0].earningsCents).toBe(96_265n);
    expect(plan.totalEarningsCents).toBe(
      plan.rungs.reduce((acc, r) => acc + r.earningsCents, 0n),
    );
  });

  it("drops zero-cent rungs so no draft transfer can be for $0", () => {
    // 1 cent across balanced weights: only the largest remainder gets it.
    const plan = planLadder({
      totalCents: 1n,
      weights: BALANCED,
      auctions: AUCTIONS,
      purchaseDate: "2026-07-10",
    });
    expect(plan.rungs).toHaveLength(1);
    expect(plan.totalAllocatedCents).toBe(1n);
  });

  it("excludes zero-weight terms entirely", () => {
    const plan = planLadder({
      totalCents: 100_000_000n,
      weights: weightsOf([0, 0, 100, 0, 0, 0]),
      auctions: AUCTIONS,
      purchaseDate: "2026-07-10",
    });
    expect(plan.rungs).toHaveLength(1);
    expect(plan.rungs[0].term).toBe("13-week");
    expect(plan.rungs[0].cusip).toBe("912797UJ4");
    expect(plan.blendedYieldPct).toBe("3.823");
  });

  it("returns the empty plan for a zero total", () => {
    const plan = planLadder({
      totalCents: 0n,
      weights: BALANCED,
      auctions: AUCTIONS,
      purchaseDate: "2026-07-10",
    });
    expect(plan).toEqual({
      rungs: [],
      totalAllocatedCents: 0n,
      totalEarningsCents: 0n,
      blendedYieldPct: null,
    });
  });

  it("rejects a negative total, bad weights, and a missing auction", () => {
    const base = { weights: BALANCED, auctions: AUCTIONS, purchaseDate: "2026-07-10" };
    expect(() => planLadder({ ...base, totalCents: -1n })).toThrow(/non-negative/);
    expect(() =>
      planLadder({ ...base, totalCents: 100n, weights: weightsOf([1, 0, 0, 0, 0, 0]) }),
    ).toThrow(/sum to 100/);
    expect(() =>
      planLadder({
        ...base,
        totalCents: 100_000_000n,
        auctions: AUCTIONS.filter((a) => a.term !== "26-week"),
      }),
    ).toThrow(/No 26-week auction/);
  });
});

describe("monthlyBurnCents", () => {
  const entry = (
    id: string,
    date: string,
    debit: "ext:payroll" | "ext:vendors" | "operating",
    credit: "operating" | "ext:revenue",
    amountCents: bigint,
  ): JournalEntry =>
    journalEntry({
      id,
      date,
      postedAt: `${date}T12:00:00.000Z`,
      description: id,
      lines: [
        { accountId: debit, direction: "debit", amountCents },
        { accountId: credit, direction: "credit", amountCents },
      ],
    });

  it("averages trailing-90-day payroll and vendor outflows over 3 months", () => {
    const entries = [
      entry("je:1", "2026-05-01", "ext:payroll", "operating", 30_000_00n),
      entry("je:2", "2026-06-01", "ext:vendors", "operating", 15_000_00n),
      entry("je:3", "2026-07-01", "ext:payroll", "operating", 30_000_00n),
    ];
    expect(monthlyBurnCents(entries, "2026-07-10")).toBe(25_000_00n);
  });

  it("ignores outflows outside the window and inflows inside it", () => {
    const entries = [
      // 2026-04-11 is 90 days before asOf — one day too old.
      entry("je:old", "2026-04-11", "ext:payroll", "operating", 90_000_00n),
      // Window starts 2026-04-12 (89 days before asOf, inclusive).
      entry("je:edge", "2026-04-12", "ext:vendors", "operating", 9_000_00n),
      // Revenue is an operating debit, not a burn line.
      entry("je:rev", "2026-06-01", "operating", "ext:revenue", 50_000_00n),
      // After asOf: the future doesn't burn yet.
      entry("je:future", "2026-07-11", "ext:payroll", "operating", 30_000_00n),
    ];
    expect(monthlyBurnCents(entries, "2026-07-10")).toBe(3_000_00n);
  });

  it("returns zero for an empty journal", () => {
    expect(monthlyBurnCents([], "2026-07-10")).toBe(0n);
  });
});

describe("ladderGuardrails", () => {
  const burn = 1_000_000_00n; // $1M/month → $2M buffer

  it("flags nothing when the allocation leaves the buffer intact", () => {
    const g = ladderGuardrails(5_000_000_00n, 3_000_000_00n, burn);
    expect(g).toEqual({
      bufferCents: BURN_BUFFER_MONTHS * burn,
      remainingCents: 2_000_000_00n,
      exceedsBalance: false,
      breachesBuffer: false,
    });
  });

  it("warns when operating would drop below 2× monthly burn", () => {
    const g = ladderGuardrails(5_000_000_00n, 3_000_000_01n, burn);
    expect(g.exceedsBalance).toBe(false);
    expect(g.breachesBuffer).toBe(true);
  });

  it("hard-stops an allocation above the operating balance", () => {
    const g = ladderGuardrails(5_000_000_00n, 5_000_000_01n, burn);
    expect(g.exceedsBalance).toBe(true);
    // The hard stop supersedes the warning.
    expect(g.breachesBuffer).toBe(false);
    expect(g.remainingCents).toBe(-1n);
  });

  it("does not warn on a zero allocation even when already under the buffer", () => {
    const g = ladderGuardrails(1_000_000_00n, 0n, burn);
    expect(g.breachesBuffer).toBe(false);
    expect(g.exceedsBalance).toBe(false);
  });
});

describe("presetWeights", () => {
  it("every preset sums to 100 with no negative rungs", () => {
    for (const preset of ["conservative", "balanced", "maximize"] as const) {
      const weights = presetWeights(preset, AUCTIONS);
      expect(sumOf(weights)).toBe(100);
      for (const t of BILL_TERMS) expect(weights[t]).toBeGreaterThanOrEqual(0);
    }
  });

  it("conservative stays inside 17 weeks", () => {
    const weights = presetWeights("conservative", AUCTIONS);
    expect(weights["26-week"]).toBe(0);
    expect(weights["52-week"]).toBe(0);
    expect(weights["4-week"]).toBeGreaterThan(weights["17-week"]);
  });

  it("maximize picks the two highest-yielding terms 60/40 from the live curve", () => {
    // Snapshot curve is upward-sloping: 52-week (4.032) and 26-week (3.96) lead.
    expect(presetWeights("maximize", AUCTIONS)).toEqual(
      weightsOf([0, 0, 0, 0, 40, 60]),
    );
  });

  it("maximize breaks yield ties toward the shorter term", () => {
    const flat = AUCTIONS.map((a) => ({ ...a, investmentRate: "4.0" }));
    expect(presetWeights("maximize", flat)).toEqual(weightsOf([60, 40, 0, 0, 0, 0]));
  });

  it("maximize compares rates numerically across differing precisions", () => {
    // "4.10" and "4.1" are the same rate spelled at different scales; both
    // beat "3.9" and the tie resolves to the shorter of the two (8-week).
    const rates = ["3.9", "4.10", "4.1", "2", "3.05", "1.999"];
    const mixed = AUCTIONS.map((a, i) => ({ ...a, investmentRate: rates[i] }));
    expect(presetWeights("maximize", mixed)).toEqual(weightsOf([0, 60, 40, 0, 0, 0]));
  });

  it("maximize requires every term to be quoted", () => {
    expect(() =>
      presetWeights("maximize", AUCTIONS.filter((a) => a.term !== "4-week")),
    ).toThrow(/No 4-week auction/);
  });
});
