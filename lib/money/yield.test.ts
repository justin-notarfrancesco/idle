import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  accrueSimpleInterest,
  aprToApy,
  apyToApr,
  bondEquivalentYield,
  money,
} from "./index";

describe("bondEquivalentYield", () => {
  /**
   * Golden values: published Treasury bill auction results. The auction
   * "high rate" is the discount rate and the "investment rate" is the
   * coupon-equivalent (bond-equivalent) yield, both published to 3 decimals.
   *
   * Source: Treasury FiscalData auction query, retrieved 2026-07-09:
   * https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/auctions_query?filter=security_type:eq:Bill
   * Days to maturity are actual days from issue date to maturity date.
   */
  it.each([
    // [term, issue → maturity, days, discount %, published investment rate %]
    ["4-week", "2026-07-14 → 2026-08-11", 28, "3.630", "3.691"],
    ["8-week", "2026-07-14 → 2026-09-08", 56, "3.635", "3.706"],
    ["13-week", "2026-07-09 → 2026-10-08", 91, "3.735", "3.823"],
    ["17-week", "2026-07-14 → 2026-11-10", 119, "3.790", "3.891"],
    ["26-week", "2026-07-09 → 2027-01-07", 182, "3.830", "3.960"],
  ])("matches the published %s auction (%s)", (_term, _dates, days, discount, published) => {
    expect(bondEquivalentYield(discount, days)).toBe(published);
  });

  it("matches the published 52-week auction via the >half-year quadratic", () => {
    // 52-week bill, 2026-07-09 → 2027-07-08 (364 days), high rate 3.860%,
    // published investment rate 4.032% — exercises the 31 CFR 356 app. B
    // compounding formula rather than simple annualization.
    expect(bondEquivalentYield("3.860", 364)).toBe("4.032");
  });

  it("annualizes over 366 days when the following year has a leap day", () => {
    // Same 13-week auction inputs, leap-year basis: 366·d/(360 − d·t).
    expect(bondEquivalentYield("3.735", 91, { daysInYear: 366 })).toBe("3.833");
  });

  it("honors decimalPlaces", () => {
    expect(bondEquivalentYield("3.735", 91, { decimalPlaces: 5 })).toBe("3.82297");
  });

  it("property: BEY always exceeds the discount rate", () => {
    // 360-day discounting on ≤365 actual days guarantees d < BEY.
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1000 }), // basis points, 0.01%–10.00%
        fc.integer({ min: 1, max: 364 }),
        (bp, days) => {
          const discount = (bp / 100).toFixed(2);
          // Compare at 10 decimal places: at 0.01% over 1 day the excess
          // only shows up past the published 3-decimal precision.
          expect(
            Number(bondEquivalentYield(discount, days, { decimalPlaces: 10 })),
          ).toBeGreaterThan(Number(discount));
        },
      ),
    );
  });

  it("rejects invalid days to maturity", () => {
    expect(() => bondEquivalentYield("3.735", 0)).toThrow(RangeError);
    expect(() => bondEquivalentYield("3.735", 367)).toThrow(RangeError);
    expect(() => bondEquivalentYield("3.735", 90.5)).toThrow(RangeError);
  });

  it("rejects rates outside (0, 360/t)", () => {
    expect(() => bondEquivalentYield("-1.00", 91)).toThrow(RangeError);
    // d·t = 0.9999 × 364 ≥ 360 → the implied price is ≤ 0.
    expect(() => bondEquivalentYield("99.99", 364)).toThrow(RangeError);
  });

  it("rejects malformed rate strings", () => {
    expect(() => bondEquivalentYield("4.33%", 91)).toThrow(SyntaxError);
    expect(() => bondEquivalentYield("1e-2", 91)).toThrow(SyntaxError);
  });
});

describe("accrueSimpleInterest", () => {
  const million = money(1_000_000_00n);

  it("accrues on actual/360 (money-market convention)", () => {
    // $1,000,000 × 4.33% × 30/360 = $3,608.333… → $3,608.33 half-even
    expect(accrueSimpleInterest(million, "4.33", 30, 360)).toEqual(money(3608_33n));
  });

  it("accrues on actual/365 by default", () => {
    // $1,000,000 × 4.33% × 30/365 = $3,558.904… → $3,558.90
    expect(accrueSimpleInterest(million, "4.33", 30)).toEqual(money(3558_90n));
  });

  it("rounds the final cent half-even", () => {
    // $1.50 × 3.65% × 100/365 = 1.5¢ exactly → 2¢ (to even)
    expect(accrueSimpleInterest(money(150n), "3.65", 100, 365)).toEqual(money(2n));
    // $2.50 × 3.65% × 100/365 = 2.5¢ exactly → 2¢ (to even)
    expect(accrueSimpleInterest(money(250n), "3.65", 100, 365)).toEqual(money(2n));
  });

  it("honors an explicit rounding mode", () => {
    expect(accrueSimpleInterest(money(250n), "3.65", 100, 365, "half-up")).toEqual(
      money(3n),
    );
    expect(accrueSimpleInterest(million, "4.33", 30, 360, "down")).toEqual(money(3608_33n));
  });

  it("handles zero days and negative rates", () => {
    expect(accrueSimpleInterest(million, "4.33", 0)).toEqual(money(0n));
    expect(accrueSimpleInterest(million, "-1.00", 365)).toEqual(money(-10_000_00n));
  });

  it("rejects invalid inputs", () => {
    expect(() => accrueSimpleInterest(million, "4.33", -1)).toThrow(RangeError);
    expect(() => accrueSimpleInterest(million, "4.33", 1.5)).toThrow(RangeError);
    expect(() => accrueSimpleInterest(million, "4,33", 30)).toThrow(SyntaxError);
  });
});

describe("APR ↔ APY", () => {
  it("aprToApy compounds a nominal rate", () => {
    expect(aprToApy("5.00", 12)).toBe("5.1162"); // monthly
    expect(aprToApy("5.00", 365)).toBe("5.1267"); // daily
    expect(aprToApy("5.00", 1)).toBe("5.0000"); // annual = identity
    expect(aprToApy("0", 12)).toBe("0.0000");
  });

  it("apyToApr inverts it", () => {
    expect(apyToApr("5.1162", 12)).toBe("5.0000");
    expect(apyToApr("5.1267", 365)).toBe("5.0000");
    expect(apyToApr("5.00", 1)).toBe("5.0000");
  });

  it("honors decimalPlaces", () => {
    expect(aprToApy("5.00", 12, 2)).toBe("5.12");
    expect(apyToApr("5.12", 12, 2)).toBe("5.00");
  });

  it("property: APR → APY → APR round-trips", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2000 }), // 0.00%–20.00% in basis points
        fc.constantFrom(1, 2, 4, 12, 52, 365),
        (bp, n) => {
          const apr = (bp / 100).toFixed(2);
          const roundTripped = apyToApr(aprToApy(apr, n, 10), n, 2);
          expect(Number(roundTripped)).toBeCloseTo(Number(apr), 2);
        },
      ),
    );
  });

  it("property: APY ≥ APR, with equality only for annual compounding", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 2000 }),
        fc.constantFrom(2, 4, 12, 52, 365),
        (bp, n) => {
          const apr = (bp / 100).toFixed(2);
          // 10 decimal places: at 0.01% APR the compounding gain is ~2.5e-9.
          expect(Number(aprToApy(apr, n, 10))).toBeGreaterThan(Number(apr));
        },
      ),
    );
  });

  it("rejects invalid inputs", () => {
    expect(() => aprToApy("5.00", 0)).toThrow(RangeError);
    expect(() => aprToApy("5.00", 1.5)).toThrow(RangeError);
    expect(() => aprToApy("5%", 12)).toThrow(SyntaxError);
    expect(() => apyToApr("abc", 12)).toThrow(SyntaxError);
    expect(() => apyToApr("-100", 12)).toThrow(RangeError);
    expect(() => apyToApr("5.00", 0)).toThrow(RangeError);
  });
});
