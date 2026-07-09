import { describe, expect, it } from "vitest";
import { formatCents, formatMoney, formatMoneyCompact, money } from "./index";

describe("formatCents", () => {
  it("formats zero", () => {
    expect(formatCents(0n)).toBe("$0.00");
  });

  it("formats dollars and cents with thousands separators", () => {
    expect(formatCents(123456n)).toBe("$1,234.56");
  });

  it("formats sub-dollar amounts", () => {
    expect(formatCents(7n)).toBe("$0.07");
  });

  it("formats negative amounts", () => {
    expect(formatCents(-9950n)).toBe("-$99.50");
  });

  it("stays exact beyond Number.MAX_SAFE_INTEGER", () => {
    expect(formatCents(9_007_199_254_740_993_00n)).toBe(
      "$9,007,199,254,740,993.00",
    );
  });
});

describe("formatMoney", () => {
  it("formats with the default en-US locale", () => {
    expect(formatMoney(money(120488210n))).toBe("$1,204,882.10");
    expect(formatMoney(money(7n))).toBe("$0.07");
  });

  it("renders negatives with a sign by default", () => {
    expect(formatMoney(money(-123456n))).toBe("-$1,234.56");
  });

  it("renders accounting negatives in parentheses", () => {
    expect(formatMoney(money(-123456n), { negative: "accounting" })).toBe("($1,234.56)");
    // Positive amounts are unaffected by the accounting option.
    expect(formatMoney(money(123456n), { negative: "accounting" })).toBe("$1,234.56");
  });

  it("is locale-aware", () => {
    expect(formatMoney(money(120488210n), { locale: "en-GB" })).toBe("US$1,204,882.10");
  });

  it("stays exact beyond Number.MAX_SAFE_INTEGER", () => {
    // 2^53 + 1 dollars and 31 cents survives, digit for digit.
    expect(formatMoney(money(9_007_199_254_740_993_31n))).toBe(
      "$9,007,199,254,740,993.31",
    );
  });
});

describe("formatMoneyCompact", () => {
  it("shows one fraction digit with a magnitude suffix", () => {
    expect(formatMoneyCompact(money(14_200_000_00n))).toBe("$14.2M");
    expect(formatMoneyCompact(money(982_400_00n))).toBe("$982.4K");
    expect(formatMoneyCompact(money(1_100_000_000_00n))).toBe("$1.1B");
    expect(formatMoneyCompact(money(14_200_000_000_000_00n))).toBe("$14.2T");
  });

  it("drops a trailing .0", () => {
    expect(formatMoneyCompact(money(14_000_000_00n))).toBe("$14M");
    expect(formatMoneyCompact(money(1_000_00n))).toBe("$1K");
  });

  it("rounds half-even and carries across magnitude boundaries", () => {
    expect(formatMoneyCompact(money(14_250_000_00n))).toBe("$14.2M"); // tie → even
    expect(formatMoneyCompact(money(14_350_000_00n))).toBe("$14.4M"); // tie → even
    expect(formatMoneyCompact(money(999_950_00n))).toBe("$1M"); // $999,950 carries up
  });

  it("keeps full cents below $1,000", () => {
    expect(formatMoneyCompact(money(48210n))).toBe("$482.10");
    expect(formatMoneyCompact(money(-99999n))).toBe("-$999.99");
  });

  it("formats negatives", () => {
    expect(formatMoneyCompact(money(-14_200_000_00n))).toBe("-$14.2M");
  });

  it("is locale-aware", () => {
    // en-GB's compact suffix casing ("M" vs "m") varies across ICU versions,
    // so assert the locale-dependent currency prefix and digits only.
    expect(formatMoneyCompact(money(14_200_000_00n), { locale: "en-GB" })).toMatch(
      /^US\$14\.2[Mm]$/,
    );
  });
});
