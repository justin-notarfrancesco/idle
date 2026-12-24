import { describe, expect, it } from "vitest";
import {
  billFreshnessLimitDays,
  describeSource,
  isBillStale,
  isBundleExpired,
  isOlderThan,
  reassessBundle,
  staleRates,
} from "./freshness";
import { loadSnapshot } from "./snapshot";
import { BILL_TERMS, type RateKey, type RatesBundle } from "./types";

const ALL_KEYS: RateKey[] = [
  "sofr",
  "effectiveFedFunds",
  "threeMonth",
  "sixMonth",
  "mortgage30Year",
  "yieldCurve",
  ...BILL_TERMS,
];

describe("isOlderThan", () => {
  it("allows a value exactly at its limit and rejects the next day", () => {
    expect(isOlderThan("2026-12-14", 10, new Date("2026-12-24T17:00:00Z"))).toBe(false);
    expect(isOlderThan("2026-12-14", 10, new Date("2026-12-25T17:00:00Z"))).toBe(true);
  });

  it("counts days on the New York calendar, not UTC", () => {
    // 03:00 UTC on the 25th is still the evening of the 24th in New York.
    expect(isOlderThan("2026-12-14", 10, new Date("2026-12-25T03:00:00Z"))).toBe(false);
  });
});

describe("bill limits", () => {
  it("gives the 4-weekly 52-week bill longer than the weekly terms", () => {
    const now = new Date("2026-12-22T17:00:00Z");
    // 28 days on: routine for the 52-week, a missed auction for the others.
    expect(isBillStale("52-week", "2026-11-24", now)).toBe(false);
    expect(isBillStale("13-week", "2026-11-24", now)).toBe(true);
    for (const term of BILL_TERMS) {
      const cycle = term === "52-week" ? 28 : 7;
      expect(billFreshnessLimitDays(term)).toBeGreaterThan(cycle);
      expect(billFreshnessLimitDays(term)).toBeLessThan(cycle * 2);
    }
  });

  it("flags the October 13-week result this check was written for", () => {
    expect(isBillStale("13-week", "2026-10-13", new Date("2026-12-24T17:00:00Z"))).toBe(true);
  });
});

describe("describeSource", () => {
  it("is live only when every value is upstream and current", () => {
    expect(describeSource([], [])).toBe("live");
    expect(describeSource([], ["13-week"])).toBe("mixed");
    expect(describeSource(["sofr"], [])).toBe("mixed");
  });

  it("separates all-old upstream data from the snapshot", () => {
    expect(describeSource([], ALL_KEYS)).toBe("stale");
    expect(describeSource(ALL_KEYS, [])).toBe("snapshot");
    expect(describeSource(ALL_KEYS, ALL_KEYS)).toBe("snapshot");
  });
});

describe("reassessBundle", () => {
  const { data } = loadSnapshot(); // observed 2026-07-06 … 07-09
  const bundle: RatesBundle = {
    ...data,
    source: "live",
    fallbacks: [],
    stale: [],
    fetchedAt: "2026-07-09T23:55:00.000Z",
    assembledAt: "2026-07-09T23:55:00.000Z",
  };

  it("keeps a current bundle live", () => {
    expect(staleRates(bundle, new Date("2026-07-10T12:00:00Z"))).toEqual([]);
    expect(reassessBundle(bundle, new Date("2026-07-10T12:00:00Z")).source).toBe("live");
  });

  it("withdraws a cached live label as the bundle ages, term by term", () => {
    const later = reassessBundle(bundle, new Date("2026-07-25T12:00:00Z"));
    expect(later.source).toBe("mixed");
    expect(later.stale).toContain("13-week");
    expect(later.stale).not.toContain("52-week");
    expect(later.auctions).toBe(bundle.auctions);

    expect(reassessBundle(bundle, new Date("2026-09-25T12:00:00Z")).source).toBe("stale");
  });

  it("expires a bundle after a day, by when it was built", () => {
    expect(isBundleExpired(bundle, new Date("2026-07-10T23:55:00Z"))).toBe(false);
    expect(isBundleExpired(bundle, new Date("2026-07-10T23:55:01Z"))).toBe(true);
    // An old snapshot rebuilt just now is not an expired cache entry.
    const rebuilt = { ...bundle, assembledAt: "2026-12-24T12:00:00.000Z" };
    expect(isBundleExpired(rebuilt, new Date("2026-12-24T12:01:00Z"))).toBe(false);
  });
});
