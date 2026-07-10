import { describe, expect, it } from "vitest";
import { normalizeRate } from "./schemas";

describe("normalizeRate", () => {
  it("normalizes upstream representations to plain decimal strings", () => {
    expect(normalizeRate("3.735000")).toBe("3.735");
    expect(normalizeRate(" 3.58 ")).toBe("3.58");
    expect(normalizeRate("4")).toBe("4");
    expect(normalizeRate("-0.25")).toBe("-0.25");
  });

  it("rejects upstream sentinels and junk — they must be handled before this point", () => {
    for (const bad of [".", "null", "", "3,58", "4.2%", "NaN"]) {
      expect(() => normalizeRate(bad)).toThrow(SyntaxError);
    }
  });
});
