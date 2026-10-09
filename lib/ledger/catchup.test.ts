import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { deriveBalances } from "./accounts";
import { generateCatchUpData } from "./catchup";
import { daysBetween, easternInstant } from "./calendar";
import { entriesBalance, simpleEntry } from "./journal";
import type { SeedRates } from "./seed";
import { createLedgerStore, selectBalances } from "./store";
import type { JournalEntry } from "./types";

const RATES: SeedRates = {
  moneyMarketRatePct: "4.28",
  auctions: [
    {
      term: "13-week",
      cusip: "912797KX8",
      asOf: "2026-07-06",
      issueDate: "2026-07-09",
      maturityDate: "2026-10-08",
      highRate: "3.860",
      investmentRate: "3.964",
    },
    {
      term: "26-week",
      cusip: "912797LB5",
      asOf: "2026-07-06",
      issueDate: "2026-07-09",
      maturityDate: "2027-01-07",
      highRate: "3.720",
      investmentRate: "3.867",
    },
  ],
};

/** The demo's original seed day and a return visit five weeks later. */
const END = "2026-07-09";
const RETURN = easternInstant("2026-08-14", "12:00");

// catchUpDemo honours its `now`, but the advanceClock(0) it runs afterwards
// reads the real clock. Pin that clock to the return visit so seeded bills
// maturing after it (e.g. tb:seed:3 on 2026-08-26) don't mature mid-test.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(RETURN);
});
afterEach(() => {
  vi.useRealTimers();
});

function memoryStorage(): StateStorage {
  const data = new Map<string, string>();
  return {
    getItem: (name) => data.get(name) ?? null,
    setItem: (name, value) => void data.set(name, value),
    removeItem: (name) => void data.delete(name),
  };
}

function seededStore() {
  const store = createLedgerStore({ storage: memoryStorage() });
  store.getState().resetDemo(RATES, { seed: 7, endDate: END });
  return store;
}

function lastEntryDate(entries: readonly JournalEntry[]): string {
  return entries.reduce((max, e) => (e.date > max ? e.date : max), entries[0].date);
}

describe("catchUpDemo", () => {
  it("extends a stale journal through today with balanced recurring activity", () => {
    const store = seededStore();
    const before = store.getState().entries;
    const from = lastEntryDate(before);

    store.getState().catchUpDemo(RATES, { now: RETURN });
    const after = store.getState().entries;

    expect(after.length).toBeGreaterThan(before.length);
    expect(after.slice(0, before.length)).toEqual(before); // append-only
    const appended = after.slice(before.length);
    for (const entry of appended) {
      expect(entry.date > from).toBe(true);
      expect(entry.date <= "2026-08-14").toBe(true);
    }
    expect(entriesBalance(after)).toBe(true);

    // Five weeks away: payroll ran, vendors billed, revenue landed, and the
    // July month-end dividend accrued.
    const text = appended.map((e) => e.description).join("\n");
    expect(text).toContain("Bi-weekly payroll");
    expect(text).toContain("Amazon Web Services");
    expect(text).toContain("Pilot revenue");
    expect(text).toContain("Money market dividend");

    // No internal account was overdrawn along the way, and payroll drained
    // back to its pre-catch-up level (funding covers each run exactly).
    const balances = selectBalances(store.getState());
    for (const id of ["operating", "payroll", "treasury", "mmf"] as const) {
      expect(balances[id] >= 0n, `${id} must not overdraw`).toBe(true);
    }
    expect(balances.payroll).toBe(deriveBalances(before).payroll);

    // The audit log narrates the catch-up.
    expect(
      store.getState().auditLog.some((e) => e.kind === "demo" && /caught up/.test(e.description)),
    ).toBe(true);
  });

  it("continues the seed's payroll cadence: runs stay 14 days apart across the boundary", () => {
    const store = seededStore();
    const isRun = (e: JournalEntry) => e.description.startsWith("Bi-weekly payroll");
    const seedRuns = store.getState().entries.filter(isRun);

    store.getState().catchUpDemo(RATES, { now: RETURN });
    const allRuns = store.getState().entries.filter(isRun);
    expect(allRuns.length).toBeGreaterThan(seedRuns.length);

    // Paydays are alternating Fridays; each run lands on the payday (or just
    // before it, around a holiday). Consecutive runs — including the pair
    // straddling the catch-up boundary — must stay a fortnight apart.
    for (let i = 1; i < allRuns.length; i++) {
      const gap = daysBetween(allRuns[i - 1].date, allRuns[i].date);
      expect(gap).toBeGreaterThanOrEqual(13);
      expect(gap).toBeLessThanOrEqual(15);
    }
  });

  it("is idempotent for a given day and deterministic across stores", () => {
    const first = seededStore();
    first.getState().catchUpDemo(RATES, { now: RETURN });
    const once = first.getState().entries;

    first.getState().catchUpDemo(RATES, { now: RETURN });
    expect(first.getState().entries).toEqual(once); // same-day reload adds nothing

    const second = seededStore();
    second.getState().catchUpDemo(RATES, { now: RETURN });
    expect(second.getState().entries).toEqual(once); // pure in (seed, window)
  });

  it("does nothing on a fresh ledger or before seeding", () => {
    const empty = createLedgerStore({ storage: memoryStorage() });
    empty.getState().catchUpDemo(RATES, { now: RETURN });
    expect(empty.getState().entries).toHaveLength(0);

    vi.setSystemTime(easternInstant(END, "12:00"));
    const fresh = seededStore();
    const before = fresh.getState().entries;
    fresh.getState().catchUpDemo(RATES, { now: easternInstant(END, "12:00") });
    expect(fresh.getState().entries).toEqual(before);
  });

  it("survives a return visit beyond the supported Fed calendar", () => {
    const store = seededStore();
    const run = () =>
      store.getState().catchUpDemo(RATES, { now: easternInstant("2028-06-01", "12:00") });
    expect(run).not.toThrow();
    // The clamp still fills the in-range span rather than giving up entirely.
    expect(lastEntryDate(store.getState().entries) > "2027-10-31").toBe(true);
    expect(entriesBalance(store.getState().entries)).toBe(true);
  });
});

describe("generateCatchUpData liquidity backstop", () => {
  /**
   * A hand-built journal with thin checking and a funded money market:
   * catch-up must sweep from the fund to cover payroll instead of
   * overdrawing (the seed generator throws here; catch-up may not).
   */
  function thinOperatingJournal(): JournalEntry[] {
    const at = (date: string, id: string, debit: string, credit: string, cents: bigint) =>
      simpleEntry({
        id: `je:test:${id}`,
        date,
        postedAt: easternInstant(date, "10:00").toISOString(),
        description: `test ${id}`,
        debit,
        credit,
        amountCents: cents,
      });
    return [
      at("2026-06-01", "equity", "operating", "ext:equity", 900_000_00n),
      at("2026-06-02", "sweep", "mmf", "operating", 700_000_00n),
      // One payroll cycle to anchor the cadence (Friday 2026-06-26).
      at("2026-06-25", "fund", "payroll", "operating", 80_000_00n),
      at("2026-06-26", "run", "ext:payroll", "payroll", 80_000_00n),
    ];
  }

  it("sweeps from the money market rather than overdrawing operating", () => {
    const entries = thinOperatingJournal();
    const { entries: appended } = generateCatchUpData(RATES, {
      entries,
      seedNumber: 7,
      from: "2026-06-26",
      to: "2026-07-31",
    });

    // Operating started at $120k; the ~$390k payroll cycle on 2026-07-10
    // cannot clear without help from the fund.
    const sweeps = appended.filter((e) => e.description.includes("Liquidity sweep"));
    expect(sweeps.length).toBeGreaterThan(0);
    expect(appended.some((e) => e.description.startsWith("Bi-weekly payroll"))).toBe(true);

    // Replay the whole history: no internal account ever goes negative.
    const balances = { operating: 0n, payroll: 0n, treasury: 0n, mmf: 0n };
    for (const entry of [...entries, ...appended]) {
      for (const line of entry.lines) {
        if (!(line.accountId in balances)) continue;
        const id = line.accountId as keyof typeof balances;
        balances[id] += line.direction === "debit" ? line.amountCents : -line.amountCents;
        expect(balances[id] >= 0n, `${id} overdrawn at ${entry.id}`).toBe(true);
      }
    }
    expect(entriesBalance([...entries, ...appended])).toBe(true);
  });

  it("skips outflows entirely once operating and the fund are both exhausted", () => {
    // Same journal, but the fund holds pocket change: most outflows must be
    // skipped, revenue still lands, and nothing overdraws or throws.
    const entries = thinOperatingJournal().map((e) =>
      e.id === "je:test:sweep"
        ? simpleEntry({
            id: e.id,
            date: e.date,
            postedAt: e.postedAt,
            description: e.description,
            debit: "mmf",
            credit: "operating",
            amountCents: 819_000_00n, // operating: $900k − $819k − $80k fund = $1k
          })
        : e,
    );
    // And the fund itself is nearly spent — no backstop left to sweep from.
    entries.push(
      simpleEntry({
        id: "je:test:drain",
        date: "2026-06-27",
        postedAt: easternInstant("2026-06-27", "10:00").toISOString(),
        description: "test drain",
        debit: "ext:vendors",
        credit: "mmf",
        amountCents: 818_000_00n,
      }),
    );

    const { entries: appended } = generateCatchUpData(RATES, {
      entries,
      seedNumber: 7,
      from: "2026-06-27",
      to: "2026-07-31",
    });

    // Payroll (~$390k) is unaffordable and must be skipped, not overdrawn.
    expect(appended.some((e) => e.description.startsWith("Bi-weekly payroll"))).toBe(false);
    expect(appended.some((e) => e.description.startsWith("Pilot revenue"))).toBe(true);
    expect(entriesBalance([...entries, ...appended])).toBe(true);
  });
});
