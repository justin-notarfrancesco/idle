import { describe, expect, it } from "vitest";
import {
  effectiveSettlementDate,
  isBusinessDay,
  isFederalReserveHoliday,
  nextBusinessDay,
  previousBusinessDay,
} from "./index";

describe("isFederalReserveHoliday", () => {
  it("knows the fixed holidays", () => {
    expect(isFederalReserveHoliday("2025-12-25")).toBe(true);
    expect(isFederalReserveHoliday("2026-06-19")).toBe(true); // Juneteenth (Friday)
    expect(isFederalReserveHoliday("2025-12-24")).toBe(false);
  });

  it("Sunday holidays are observed the following Monday", () => {
    expect(isFederalReserveHoliday("2027-07-05")).toBe(true); // July 4, 2027 is a Sunday
  });

  it("Saturday holidays are not observed on a weekday (K.8 footnote)", () => {
    expect(isFederalReserveHoliday("2026-07-03")).toBe(false); // July 4, 2026 is a Saturday
    expect(isFederalReserveHoliday("2027-06-18")).toBe(false); // Juneteenth 2027 is a Saturday
    expect(isFederalReserveHoliday("2027-12-24")).toBe(false); // Christmas 2027 is a Saturday
  });

  it("rejects dates outside the hardcoded 2025–2027 calendar", () => {
    expect(() => isFederalReserveHoliday("2024-12-31")).toThrow(RangeError);
    expect(() => isFederalReserveHoliday("2028-01-01")).toThrow(RangeError);
  });

  it("rejects malformed and impossible dates", () => {
    expect(() => isFederalReserveHoliday("07/04/2026")).toThrow(SyntaxError);
    expect(() => isFederalReserveHoliday("2026-7-4")).toThrow(SyntaxError);
    expect(() => isFederalReserveHoliday("2026-02-30")).toThrow(RangeError);
    expect(() => isFederalReserveHoliday("2026-13-01")).toThrow(RangeError);
  });
});

describe("isBusinessDay", () => {
  it("weekdays are business days", () => {
    expect(isBusinessDay("2026-07-08")).toBe(true); // Wednesday
  });

  it("weekends are not", () => {
    expect(isBusinessDay("2026-07-11")).toBe(false); // Saturday
    expect(isBusinessDay("2026-07-12")).toBe(false); // Sunday
  });

  it("holidays are not", () => {
    expect(isBusinessDay("2025-11-27")).toBe(false); // Thanksgiving
  });
});

describe("nextBusinessDay / previousBusinessDay", () => {
  it("Dec 31 → Jan 2: skips New Year's Day across the year boundary", () => {
    expect(nextBusinessDay("2025-12-31")).toBe("2026-01-02");
    expect(previousBusinessDay("2026-01-02")).toBe("2025-12-31");
  });

  it("Dec 31, 2026 → Jan 4: New Year's Friday followed by a weekend", () => {
    expect(nextBusinessDay("2026-12-31")).toBe("2027-01-04");
  });

  it("skips a weekend followed by a Monday holiday", () => {
    expect(nextBusinessDay("2026-01-16")).toBe("2026-01-20"); // Fri → Tue over MLK Day
    expect(previousBusinessDay("2026-01-20")).toBe("2026-01-16");
  });

  it("July 3, 2026 is a working Friday (Saturday July 4 not observed)", () => {
    expect(nextBusinessDay("2026-07-02")).toBe("2026-07-03");
    expect(nextBusinessDay("2026-07-03")).toBe("2026-07-06");
  });

  it("skips mid-week holidays", () => {
    expect(nextBusinessDay("2025-11-26")).toBe("2025-11-28"); // over Thanksgiving
    expect(previousBusinessDay("2025-11-28")).toBe("2025-11-26");
  });

  it("throws instead of walking off the supported calendar", () => {
    expect(() => nextBusinessDay("2027-12-31")).toThrow(RangeError);
    // Jan 2, 2025 steps back over New Year's Day into unsupported 2024.
    expect(() => previousBusinessDay("2025-01-02")).toThrow(RangeError);
  });
});

describe("effectiveSettlementDate", () => {
  // 2026-01-16 is the Friday before MLK Day (Monday 2026-01-19).
  // January is EST (UTC−5), so 16:59 ET = 21:59 UTC.
  it("Friday 4:59 PM ET before a Monday holiday settles same day", () => {
    expect(effectiveSettlementDate(new Date("2026-01-16T21:59:00Z"))).toBe("2026-01-16");
  });

  it("Friday 5:00 PM ET before a Monday holiday settles Tuesday", () => {
    expect(effectiveSettlementDate(new Date("2026-01-16T22:00:00Z"))).toBe("2026-01-20");
  });

  it("late Friday evening ET (already Saturday in UTC) still settles Tuesday", () => {
    // 23:30 ET on Jan 16 = 04:30 UTC on Jan 17 — the ET date governs.
    expect(effectiveSettlementDate(new Date("2026-01-17T04:30:00Z"))).toBe("2026-01-20");
  });

  // US DST in 2026: begins Sunday March 8, ends Sunday November 1.
  it("uses EDT after the spring-forward transition", () => {
    // Monday 2026-03-09, 21:30 UTC = 17:30 EDT → after cutoff. A hardcoded
    // EST offset would read 16:30 and settle same-day, wrongly.
    expect(effectiveSettlementDate(new Date("2026-03-09T21:30:00Z"))).toBe("2026-03-10");
    // 20:59 UTC = 16:59 EDT → just under the wire.
    expect(effectiveSettlementDate(new Date("2026-03-09T20:59:00Z"))).toBe("2026-03-09");
  });

  it("uses EST after the fall-back transition", () => {
    // Monday 2026-11-02, 21:30 UTC = 16:30 EST → before cutoff. A lingering
    // EDT offset would read 17:30 and push to Tuesday, wrongly.
    expect(effectiveSettlementDate(new Date("2026-11-02T21:30:00Z"))).toBe("2026-11-02");
    // 22:00 UTC = exactly 17:00 EST → at the cutoff → next business day.
    expect(effectiveSettlementDate(new Date("2026-11-02T22:00:00Z"))).toBe("2026-11-03");
  });

  it("instants on the DST transition day itself (a Sunday) roll forward", () => {
    expect(effectiveSettlementDate(new Date("2026-03-08T15:00:00Z"))).toBe("2026-03-09");
    expect(effectiveSettlementDate(new Date("2026-11-01T15:00:00Z"))).toBe("2026-11-02");
  });

  it("weekends and holidays roll to the next business day regardless of time", () => {
    // Saturday July 4, 2026, noon ET.
    expect(effectiveSettlementDate(new Date("2026-07-04T16:00:00Z"))).toBe("2026-07-06");
    // Thanksgiving 2025, 10:00 ET.
    expect(effectiveSettlementDate(new Date("2025-11-27T15:00:00Z"))).toBe("2025-11-28");
  });

  it("honors a custom cutoff", () => {
    // Wednesday 2026-07-08. 13:59 ET vs a 14:00 cutoff.
    expect(effectiveSettlementDate(new Date("2026-07-08T17:59:00Z"), "14:00")).toBe(
      "2026-07-08",
    );
    expect(effectiveSettlementDate(new Date("2026-07-08T18:00:00Z"), "14:00")).toBe(
      "2026-07-09",
    );
  });

  it("rejects invalid instants and cutoffs", () => {
    expect(() => effectiveSettlementDate(new Date("nope"))).toThrow(TypeError);
    expect(() => effectiveSettlementDate(new Date("2026-07-08T12:00:00Z"), "25:00")).toThrow(
      SyntaxError,
    );
    expect(() => effectiveSettlementDate(new Date("2026-07-08T12:00:00Z"), "9:00")).toThrow(
      SyntaxError, // must be zero-padded HH:MM
    );
    // Valid instant, but outside the supported holiday calendar.
    expect(() => effectiveSettlementDate(new Date("2030-01-02T12:00:00Z"))).toThrow(
      RangeError,
    );
  });
});
