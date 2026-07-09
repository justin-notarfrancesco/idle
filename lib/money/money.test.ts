import fc from "fast-check";
import { describe, expect, it } from "vitest";
// Import through the barrel so the public surface is what's under test.
import {
  abs,
  add,
  allocate,
  compare,
  divideRounded,
  equals,
  money,
  moneyFromString,
  multiply,
  negate,
  split,
  subtract,
  toDecimalString,
  type CurrencyCode,
  type Money,
  type RoundingMode,
} from "./index";

const usd = (cents: bigint): Money => money(cents);
// Only USD exists today; forge a second currency to exercise mismatch guards.
const forged = money(100n, "EUR" as unknown as CurrencyCode);

const centsArb = fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n });
const weightsArb = fc
  .array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 1, maxLength: 12 })
  .filter((ws) => ws.some((w) => w > 0));

describe("moneyFromString", () => {
  it.each([
    ["1,204,882.10", 120488210n],
    ["1204882.10", 120488210n],
    ["0.07", 7n],
    ["1.5", 150n], // one fraction digit means tenths
    ["7", 700n],
    ["-99.50", -9950n],
    ["$1,000.00", 100000n],
    ["-$0.01", -1n],
    ["  25.00  ", 2500n], // surrounding whitespace is fine
    ["9,007,199,254,740,993.00", 900719925474099300n], // beyond MAX_SAFE_INTEGER
  ])("parses %s", (input, cents) => {
    expect(moneyFromString(input)).toEqual(money(cents));
  });

  it.each([
    "",
    ".50", // no integer part
    "1.", // dangling point
    "1.2.3",
    "1e5",
    "abc",
    "+1.00", // explicit plus not accepted
    "--1.00",
    "1,23.00", // malformed grouping
    "1,000,00.00",
    "1 000.00",
    "NaN",
    "Infinity",
  ])("rejects %j", (input) => {
    expect(() => moneyFromString(input)).toThrow(SyntaxError);
  });

  it("rejects sub-cent precision instead of rounding silently", () => {
    expect(() => moneyFromString("1.005")).toThrow(/more than 2 decimal places/);
  });

  it("round-trips through toDecimalString", () => {
    fc.assert(
      fc.property(centsArb, (cents) => {
        const m = usd(cents);
        expect(moneyFromString(toDecimalString(m))).toEqual(m);
      }),
    );
  });
});

describe("toDecimalString", () => {
  it("renders exact positive and negative amounts", () => {
    expect(toDecimalString(usd(120488210n))).toBe("1204882.10");
    expect(toDecimalString(usd(-7n))).toBe("-0.07");
    expect(toDecimalString(usd(0n))).toBe("0.00");
  });
});

describe("arithmetic", () => {
  it("adds and subtracts", () => {
    expect(add(usd(150n), usd(-50n))).toEqual(usd(100n));
    expect(subtract(usd(150n), usd(200n))).toEqual(usd(-50n));
  });

  it("refuses to combine different currencies", () => {
    expect(() => add(usd(1n), forged)).toThrow(TypeError);
    expect(() => subtract(usd(1n), forged)).toThrow(/Currency mismatch/);
    expect(() => compare(usd(1n), forged)).toThrow(TypeError);
  });

  it("negate, abs, equals, compare", () => {
    expect(negate(usd(5n))).toEqual(usd(-5n));
    expect(abs(usd(-5n))).toEqual(usd(5n));
    expect(abs(usd(5n))).toEqual(usd(5n));
    expect(equals(usd(5n), usd(5n))).toBe(true);
    expect(equals(usd(5n), usd(6n))).toBe(false);
    expect(equals(usd(100n), forged)).toBe(false);
    expect(compare(usd(1n), usd(2n))).toBe(-1);
    expect(compare(usd(2n), usd(1n))).toBe(1);
    expect(compare(usd(2n), usd(2n))).toBe(0);
  });

  it("Money objects are frozen", () => {
    expect(Object.isFrozen(usd(1n))).toBe(true);
  });
});

describe("divideRounded", () => {
  it("requires a positive divisor", () => {
    expect(() => divideRounded(1n, 0n)).toThrow(RangeError);
    expect(() => divideRounded(1n, -3n)).toThrow(RangeError);
  });

  it("is exact when the division is exact", () => {
    expect(divideRounded(10n, 2n, "up")).toBe(5n);
    expect(divideRounded(-10n, 2n, "floor")).toBe(-5n);
  });

  // 7/3 ≈ 2.33 and -7/3 ≈ -2.33: below the half, so all half-modes truncate.
  // 5/2 = 2.5 and -5/2 = -2.5: exact ties. 3/2 = 1.5 rounds to even 2.
  it.each<[bigint, bigint, RoundingMode, bigint]>([
    [7n, 3n, "down", 2n],
    [7n, 3n, "up", 3n],
    [7n, 3n, "floor", 2n],
    [7n, 3n, "ceil", 3n],
    [7n, 3n, "half-up", 2n],
    [7n, 3n, "half-even", 2n],
    [8n, 3n, "half-even", 3n], // 2.67 rounds up: above the half
    [-7n, 3n, "down", -2n],
    [-7n, 3n, "up", -3n],
    [-7n, 3n, "floor", -3n],
    [-7n, 3n, "ceil", -2n],
    [-8n, 3n, "half-up", -3n],
    [5n, 2n, "half-up", 3n], // tie away from zero
    [5n, 2n, "half-even", 2n], // tie to even
    [3n, 2n, "half-even", 2n], // tie to even, upward this time
    [-5n, 2n, "half-up", -3n],
    [-5n, 2n, "half-even", -2n],
    [-3n, 2n, "half-even", -2n],
  ])("%d / %d with %s → %d", (n, d, mode, expected) => {
    expect(divideRounded(n, d, mode)).toBe(expected);
  });

  it("defaults to half-even", () => {
    expect(divideRounded(5n, 2n)).toBe(2n);
  });

  it("never strays more than one unit from the exact quotient", () => {
    const modes: RoundingMode[] = ["half-even", "half-up", "down", "up", "floor", "ceil"];
    fc.assert(
      fc.property(
        centsArb,
        fc.bigInt({ min: 1n, max: 10n ** 9n }),
        fc.constantFrom(...modes),
        (n, d, mode) => {
          const q = divideRounded(n, d, mode);
          const error = n - q * d;
          expect(error < d && error > -d).toBe(true);
        },
      ),
    );
  });

  it("half modes always pick a nearest neighbor", () => {
    fc.assert(
      fc.property(
        centsArb,
        fc.bigInt({ min: 1n, max: 10n ** 9n }),
        fc.constantFrom<RoundingMode>("half-even", "half-up"),
        (n, d, mode) => {
          const q = divideRounded(n, d, mode);
          const error = n - q * d;
          const twice = 2n * (error < 0n ? -error : error);
          expect(twice <= d).toBe(true);
        },
      ),
    );
  });
});

describe("multiply", () => {
  it("multiplies by an exact decimal factor", () => {
    expect(multiply(usd(100000n), "0.0433")).toEqual(usd(4330n)); // $1,000 × 4.33%
    expect(multiply(usd(100n), "1")).toEqual(usd(100n));
    expect(multiply(usd(100n), "-2")).toEqual(usd(-200n));
    expect(multiply(usd(-100n), "-0.5")).toEqual(usd(50n));
  });

  it("rounds half-even by default", () => {
    expect(multiply(usd(1n), "0.5")).toEqual(usd(0n)); // 0.5¢ → 0 (even)
    expect(multiply(usd(3n), "0.5")).toEqual(usd(2n)); // 1.5¢ → 2 (even)
    expect(multiply(usd(-3n), "0.5")).toEqual(usd(-2n));
  });

  it("honors an explicit rounding mode", () => {
    expect(multiply(usd(3n), "0.5", "floor")).toEqual(usd(1n));
    expect(multiply(usd(3n), "0.5", "half-up")).toEqual(usd(2n));
    expect(multiply(usd(-3n), "0.5", "floor")).toEqual(usd(-2n));
    expect(multiply(usd(-3n), "0.5", "ceil")).toEqual(usd(-1n));
  });

  it.each(["", "1,000", "1e3", "0.5.5", ".5", "abc"])("rejects factor %j", (factor) => {
    expect(() => multiply(usd(100n), factor)).toThrow(SyntaxError);
  });

  it("matches plain bigint multiplication for integer factors", () => {
    fc.assert(
      fc.property(centsArb, fc.integer({ min: -1000, max: 1000 }), (cents, k) => {
        expect(multiply(usd(cents), k.toString()).cents).toBe(cents * BigInt(k));
      }),
    );
  });
});

describe("allocate", () => {
  it("splits $100.00 three ways without losing a cent", () => {
    expect(split(usd(10000n), 3).map((p) => p.cents)).toEqual([3334n, 3333n, 3333n]);
  });

  it("distributes by proportional weights, largest remainder first", () => {
    expect(allocate(usd(5n), [1, 2]).map((p) => p.cents)).toEqual([2n, 3n]);
    expect(allocate(usd(1n), [1, 1]).map((p) => p.cents)).toEqual([1n, 0n]);
    expect(allocate(usd(10000n), [70, 20, 10]).map((p) => p.cents)).toEqual([
      7000n,
      2000n,
      1000n,
    ]);
  });

  it("allocates negative amounts symmetrically", () => {
    expect(split(usd(-10000n), 3).map((p) => p.cents)).toEqual([-3334n, -3333n, -3333n]);
  });

  it("gives zero-weight parts exactly zero", () => {
    expect(allocate(usd(101n), [0, 1]).map((p) => p.cents)).toEqual([0n, 101n]);
  });

  it("rejects bad inputs", () => {
    expect(() => allocate(usd(100n), [])).toThrow(RangeError);
    expect(() => allocate(usd(100n), [-1, 2])).toThrow(RangeError);
    expect(() => allocate(usd(100n), [1.5])).toThrow(RangeError);
    expect(() => allocate(usd(100n), [0, 0])).toThrow(RangeError);
    expect(() => split(usd(100n), 0)).toThrow(RangeError);
    expect(() => split(usd(100n), 2.5)).toThrow(RangeError);
  });

  it("property: the parts always sum exactly to the whole", () => {
    fc.assert(
      fc.property(centsArb, weightsArb, (cents, weights) => {
        const parts = allocate(usd(cents), weights);
        expect(parts).toHaveLength(weights.length);
        expect(parts.reduce((sum, p) => sum + p.cents, 0n)).toBe(cents);
      }),
      { numRuns: 500 },
    );
  });

  it("property: no part flips sign, zero weights stay zero", () => {
    fc.assert(
      fc.property(centsArb, weightsArb, (cents, weights) => {
        for (const [i, part] of allocate(usd(cents), weights).entries()) {
          if (weights[i] === 0) {
            expect(part.cents).toBe(0n);
          } else if (cents >= 0n) {
            expect(part.cents >= 0n).toBe(true);
          } else {
            expect(part.cents <= 0n).toBe(true);
          }
        }
      }),
      { numRuns: 500 },
    );
  });

  it("property: an equal split is fair to within one cent", () => {
    fc.assert(
      fc.property(centsArb, fc.integer({ min: 1, max: 50 }), (cents, n) => {
        const parts = split(usd(cents), n).map((p) => p.cents);
        const max = parts.reduce((a, b) => (a > b ? a : b));
        const min = parts.reduce((a, b) => (a < b ? a : b));
        expect(max - min <= 1n).toBe(true);
      }),
      { numRuns: 500 },
    );
  });
});
