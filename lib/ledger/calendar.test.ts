import { describe, expect, it } from "vitest";
import {
  addDays,
  dayOfWeek,
  daysBetween,
  easternDate,
  easternInstant,
} from "./calendar";

describe("addDays / daysBetween / dayOfWeek", () => {
  it("does exact calendar arithmetic across month and leap boundaries", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29"); // 2028 is a leap year
    expect(addDays("2026-03-02", -1)).toBe("2026-03-01");
    expect(daysBetween("2026-01-01", "2026-12-31")).toBe(364);
    expect(daysBetween("2026-03-02", "2026-03-01")).toBe(-1);
    expect(dayOfWeek("2026-03-02")).toBe(1); // Monday
    expect(dayOfWeek("2026-03-01")).toBe(0); // Sunday
  });

  it("rejects malformed dates", () => {
    expect(() => addDays("03/02/2026", 1)).toThrow(SyntaxError);
    expect(() => daysBetween("2026-3-2", "2026-03-05")).toThrow(SyntaxError);
  });
});

describe("easternDate / easternInstant", () => {
  it("round-trips a winter (EST, UTC−5) wall-clock time", () => {
    const instant = easternInstant("2026-01-15", "10:00");
    expect(instant.toISOString()).toBe("2026-01-15T15:00:00.000Z");
    expect(easternDate(instant)).toBe("2026-01-15");
  });

  it("round-trips a summer (EDT, UTC−4) wall-clock time", () => {
    const instant = easternInstant("2026-07-09", "14:00");
    expect(instant.toISOString()).toBe("2026-07-09T18:00:00.000Z");
    expect(easternDate(instant)).toBe("2026-07-09");
  });

  it("handles the day DST starts (2026-03-08, spring forward)", () => {
    // 01:59 is still EST…
    expect(easternInstant("2026-03-08", "01:59").toISOString()).toBe(
      "2026-03-08T06:59:00.000Z",
    );
    // …and 03:00 is already EDT.
    expect(easternInstant("2026-03-08", "03:00").toISOString()).toBe(
      "2026-03-08T07:00:00.000Z",
    );
    // 02:30 never happens on the wall clock that night.
    expect(() => easternInstant("2026-03-08", "02:30")).toThrow(RangeError);
  });

  it("easternDate differs from the UTC date late in the ET evening", () => {
    expect(easternDate(new Date("2026-07-10T02:00:00.000Z"))).toBe("2026-07-09");
  });

  it("rejects malformed inputs", () => {
    expect(() => easternInstant("2026-3-2", "10:00")).toThrow(SyntaxError);
    expect(() => easternInstant("2026-03-02", "9:00")).toThrow(SyntaxError);
    expect(() => easternInstant("2026-03-02", "24:00")).toThrow(SyntaxError);
  });
});
