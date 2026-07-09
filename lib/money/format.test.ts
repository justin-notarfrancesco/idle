import { describe, expect, it } from "vitest";
import { formatCents } from "./format";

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
