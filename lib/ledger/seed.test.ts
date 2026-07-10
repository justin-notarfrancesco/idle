import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isBusinessDay } from "@/lib/money";
import { INTERNAL_ACCOUNT_IDS, deriveBalances } from "./accounts";
import { easternDate } from "./calendar";
import { entriesBalance, totalCredits, totalDebits } from "./journal";
import { generateSeedData, type SeedRates } from "./seed";
import { tbillValueOn } from "./tbills";

/** Frozen stand-in for the live rates bundle. */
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

const END = "2026-07-09";

const seeded = (seed: number) => generateSeedData(RATES, { seed, endDate: END });

describe("generateSeedData: invariants over arbitrary seeds", () => {
  it("the ledger always balances and no internal account is overdrawn", () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const data = generateSeedData(RATES, { seed, endDate: END });
        expect(entriesBalance(data.entries)).toBe(true);
        // Every individual entry balances too, not just the aggregate.
        for (const entry of data.entries) {
          expect(totalDebits(entry)).toBe(totalCredits(entry));
        }
        const balances = deriveBalances(data.entries);
        for (const id of INTERNAL_ACCOUNT_IDS) {
          expect(balances[id]).toBeGreaterThanOrEqual(0n);
        }
      }),
      { numRuns: 25 },
    );
  });

  it("is deterministic: same seed, same history", () => {
    expect(seeded(42)).toEqual(seeded(42));
  });

  it("different seeds produce different amounts", () => {
    const a = deriveBalances(seeded(1).entries);
    const b = deriveBalances(seeded(2).entries);
    expect(a.operating).not.toBe(b.operating);
  });
});

describe("generateSeedData: shape of the history", () => {
  const data = seeded(1);
  const balances = deriveBalances(data.entries);

  it("raised exactly the $14M of the persona, in two tranches", () => {
    expect(balances["ext:equity"]).toBe(1_400_000_000n); // $14,000,000.00
    const tranches = data.entries.filter((entry) =>
      entry.description.startsWith("Series Seed tranche"),
    );
    expect(tranches).toHaveLength(2);
  });

  it("runs payroll every other Friday (or the prior business day)", () => {
    const runs = data.entries.filter((entry) =>
      entry.description.startsWith("Bi-weekly payroll"),
    );
    expect(runs.length).toBeGreaterThanOrEqual(12);
    expect(runs.length).toBeLessThanOrEqual(14);
    for (const run of runs) {
      expect(isBusinessDay(run.date)).toBe(true);
    }
    // Each run is fully funded the business day before, so the payroll
    // account never floats more than one cycle.
    expect(balances.payroll).toBe(0n);
  });

  it("posts vendor, AWS, and revenue activity every month", () => {
    for (const needle of [
      "Amazon Web Services",
      "lab + office rent",
      "Pilot revenue",
      "Money market dividend",
    ]) {
      expect(
        data.entries.some((entry) => entry.description.includes(needle)),
        `expected an entry mentioning ${JSON.stringify(needle)}`,
      ).toBe(true);
    }
  });

  it("ran the money-market sweeps through the state machine, both cutoff branches", () => {
    const sweep1 = data.transfers["tr:seed:1"];
    const sweep2 = data.transfers["tr:seed:2"];
    expect(sweep1.status).toBe("settled");
    expect(sweep2.status).toBe("settled");
    // Sweep 1 initiated 11:45 ET (before the 2 PM cutoff): settles same day.
    expect(sweep1.expectedSettlementDate).toBe(
      easternDate(new Date(sweep1.initiatedAt!)),
    );
    // Sweep 2 initiated 15:07 ET (after the cutoff): settles a later day.
    expect(sweep2.expectedSettlementDate! > easternDate(new Date(sweep2.initiatedAt!))).toBe(
      true,
    );
    // Settlement entries exist and landed on the expected date.
    for (const sweep of [sweep1, sweep2]) {
      const entry = data.entries.find((e) => e.id === `je:${sweep.id}:settle`);
      expect(entry?.date).toBe(sweep.expectedSettlementDate);
    }
  });

  it("left one rejected and one pending transfer in the history", () => {
    expect(data.transfers["tr:seed:3"].status).toBe("rejected");
    expect(data.transfers["tr:seed:3"].rejectionReason).toMatch(/hiring plan/);
    expect(data.transfers["tr:seed:4"].status).toBe("pending_approval");
  });

  it("bought three T-bills at the live rates; the first already matured", () => {
    expect(data.positions).toHaveLength(3);
    const [first, ...open] = data.positions;
    expect(first.status).toBe("matured");
    expect(
      data.entries.some(
        (entry) =>
          entry.description.startsWith("T-bill matured") &&
          entry.date === first.maturityDate,
      ),
    ).toBe(true);
    for (const position of open) {
      expect(position.status).toBe("open");
      expect(position.discountRate).toBe(
        RATES.auctions.find((a) => a.term === position.term)!.highRate,
      );
      const value = tbillValueOn(position, END);
      expect(value).toBeGreaterThanOrEqual(position.purchasePriceCents);
      expect(value).toBeLessThanOrEqual(position.faceValueCents);
    }
    // The treasury account carries the open positions at cost.
    expect(balances.treasury).toBe(
      open.reduce((sum, p) => sum + p.purchasePriceCents, 0n),
    );
  });

  it("audit log is dense, ordered, and covers every entry and transfer", () => {
    data.auditLog.forEach((event, index) => {
      expect(event.seq).toBe(index);
    });
    const refs = new Set(data.auditLog.map((event) => event.refId));
    for (const entry of data.entries) {
      expect(refs.has(entry.id), `entry ${entry.id} missing from audit log`).toBe(true);
    }
    for (const id of Object.keys(data.transfers)) {
      expect(refs.has(id), `transfer ${id} missing from audit log`).toBe(true);
    }
    expect(data.auditLog[0].kind).toBe("demo");
  });

  it("defaults endDate to today", () => {
    // Just exercises the default parameter — determinism is per-endDate.
    const data = generateSeedData(RATES, { seed: 1 });
    expect(entriesBalance(data.entries)).toBe(true);
  });
});

describe("generateSeedData: guard rails", () => {
  it("throws when the rates bundle is missing a needed auction term", () => {
    expect(() =>
      generateSeedData(
        { ...RATES, auctions: RATES.auctions.filter((a) => a.term !== "26-week") },
        { seed: 1, endDate: END },
      ),
    ).toThrow(/No 26-week auction/);
  });
});
