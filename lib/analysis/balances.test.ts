import { describe, expect, it } from "vitest";
import { journalEntry } from "@/lib/ledger";
import { dailyAccountBalances } from "./balances";

function entry(id: string, date: string, debit: string, credit: string, cents: bigint) {
  return journalEntry({
    id,
    date,
    postedAt: `${date}T14:00:00.000Z`,
    description: `test ${id}`,
    lines: [
      { accountId: debit as "operating", direction: "debit", amountCents: cents },
      { accountId: credit as "operating", direction: "credit", amountCents: cents },
    ],
  });
}

describe("dailyAccountBalances", () => {
  it("folds lines by normal direction and carries balances across gap days", () => {
    const entries = [
      entry("je:1", "2026-07-01", "operating", "ext:equity", 500_000n), // +$5,000
      entry("je:2", "2026-07-04", "ext:vendors", "operating", 120_000n), // −$1,200
    ];
    expect(dailyAccountBalances(entries, "operating")).toEqual([
      { date: "2026-07-01", cents: 500_000n },
      { date: "2026-07-02", cents: 500_000n },
      { date: "2026-07-03", cents: 500_000n },
      { date: "2026-07-04", cents: 380_000n },
    ]);
  });

  it("sums multiple same-day lines into one closing balance", () => {
    const entries = [
      entry("je:1", "2026-07-01", "operating", "ext:equity", 500_000n),
      entry("je:2", "2026-07-01", "ext:vendors", "operating", 100_000n),
    ];
    expect(dailyAccountBalances(entries, "operating")).toEqual([
      { date: "2026-07-01", cents: 400_000n },
    ]);
  });

  it("extends the carry-forward through `through` for windows ending today", () => {
    const entries = [entry("je:1", "2026-07-01", "operating", "ext:equity", 500_000n)];
    const series = dailyAccountBalances(entries, "operating", "2026-07-03");
    expect(series).toHaveLength(3);
    expect(series.at(-1)).toEqual({ date: "2026-07-03", cents: 500_000n });
  });

  it("ignores a `through` earlier than the last entry date", () => {
    const entries = [
      entry("je:1", "2026-07-01", "operating", "ext:equity", 500_000n),
      entry("je:2", "2026-07-05", "ext:vendors", "operating", 100_000n),
    ];
    expect(dailyAccountBalances(entries, "operating", "2026-07-02")).toHaveLength(5);
  });

  it("returns an empty series for an empty journal or an untouched account", () => {
    expect(dailyAccountBalances([], "operating")).toEqual([]);
    const entries = [entry("je:1", "2026-07-01", "operating", "ext:equity", 500_000n)];
    expect(dailyAccountBalances(entries, "mmf")).toEqual([]);
  });
});
