import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "./calendar";
import { TERM_DAYS, purchaseTBill, tbillInterest, tbillValueOn } from "./tbills";
import type { TBillQuote } from "./tbills";

const QUOTE: TBillQuote = {
  term: "13-week",
  cusip: "912797TEST0",
  highRate: "4.000",
  investmentRate: "4.118",
};

function buy(overrides: Partial<Parameters<typeof purchaseTBill>[0]> = {}) {
  return purchaseTBill({
    id: "tb:test",
    faceValueCents: 100_000_000n, // $1,000,000 face
    purchaseDate: "2026-03-02",
    quote: QUOTE,
    ...overrides,
  });
}

describe("purchaseTBill", () => {
  it("prices on the bank-discount basis (actual/360)", () => {
    const position = buy();
    // discount = $1,000,000 × 4.000% × 91/360 = $10,111.11 (half-even)
    expect(position.purchasePriceCents).toBe(100_000_000n - 1_011_111n);
    expect(position.maturityDate).toBe(addDays("2026-03-02", 91));
    expect(position.discountRate).toBe("4.000");
    expect(position.investmentRate).toBe("4.118");
    expect(position.status).toBe("open");
    expect(tbillInterest(position)).toBe(1_011_111n);
  });

  it("supports every published term", () => {
    expect(TERM_DAYS).toEqual({
      "4-week": 28,
      "8-week": 56,
      "13-week": 91,
      "17-week": 119,
      "26-week": 182,
      "52-week": 364,
    });
    for (const [term, days] of Object.entries(TERM_DAYS)) {
      const position = buy({ quote: { ...QUOTE, term: term as TBillQuote["term"] } });
      expect(position.maturityDate).toBe(addDays("2026-03-02", days));
      expect(position.purchasePriceCents).toBeGreaterThan(0n);
      expect(position.purchasePriceCents).toBeLessThan(position.faceValueCents);
    }
  });

  it("rejects non-positive face values", () => {
    expect(() => buy({ faceValueCents: 0n })).toThrow(/must be positive/);
    expect(() => buy({ faceValueCents: -1n })).toThrow(/must be positive/);
  });

  it("rejects rates that consume the whole face value", () => {
    expect(() => buy({ quote: { ...QUOTE, term: "52-week", highRate: "99.999" } })).toThrow(
      /consumes the entire face value/,
    );
  });
});

describe("tbillValueOn", () => {
  it("equals the purchase price on the purchase date and face at maturity", () => {
    const position = buy();
    expect(tbillValueOn(position, position.purchaseDate)).toBe(position.purchasePriceCents);
    expect(tbillValueOn(position, position.maturityDate)).toBe(position.faceValueCents);
  });

  it("clamps outside the position's life", () => {
    const position = buy();
    expect(tbillValueOn(position, addDays(position.purchaseDate, -30))).toBe(
      position.purchasePriceCents,
    );
    expect(tbillValueOn(position, addDays(position.maturityDate, 30))).toBe(
      position.faceValueCents,
    );
  });

  it("accretes at the purchase-time rate: halfway leaves half the discount", () => {
    const position = buy();
    // 45 days remaining of 91: remaining discount = face × 4% × 45/360
    const remaining = tbillValueOn(position, addDays(position.maturityDate, -45));
    expect(position.faceValueCents - remaining).toBe(500_000n);
  });

  it("property: value is monotonic from price to face over the term", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1_000_00n, max: 10n ** 12n }),
        fc.integer({ min: 0, max: 9999 }).map((n) => (n / 1000).toFixed(3)),
        fc.integer({ min: 0, max: 91 }),
        (faceValueCents, highRate, day) => {
          const position = buy({ faceValueCents, quote: { ...QUOTE, highRate } });
          const value = tbillValueOn(position, addDays(position.purchaseDate, day));
          const next = tbillValueOn(position, addDays(position.purchaseDate, day + 1));
          expect(value).toBeGreaterThanOrEqual(position.purchasePriceCents);
          expect(next).toBeLessThanOrEqual(position.faceValueCents);
          expect(next).toBeGreaterThanOrEqual(value);
        },
      ),
    );
  });
});
