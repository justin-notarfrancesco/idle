import { describe, expect, it } from "vitest";
import type { StateStorage } from "zustand/middleware";
import {
  CHAOS_FAILURE_RATE,
  chaosEnabled,
  commitOverNetwork,
} from "./transfer-workflow";
import { easternInstant } from "@/lib/ledger/calendar";
import { entriesBalance } from "@/lib/ledger/journal";
import { createLedgerStore, demoNow, selectBalances, type SeedRates } from "@/lib/ledger";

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
const TODAY = "2026-07-10";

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

const alwaysFail = () => 0; // < CHAOS_FAILURE_RATE
const alwaysSucceed = () => 0.999; // ≥ CHAOS_FAILURE_RATE

describe("commitOverNetwork", () => {
  it("runs the mutation only after the request succeeds", async () => {
    let ran = 0;
    const outcome = await commitOverNetwork(() => ++ran, {
      chaos: true,
      rng: alwaysSucceed,
      delayMs: 0,
    });
    expect(outcome).toEqual({ ok: true, value: 1 });
    expect(ran).toBe(1);
  });

  it("never runs the mutation when chaos drops the request", async () => {
    let ran = 0;
    const outcome = await commitOverNetwork(() => ++ran, {
      chaos: true,
      rng: alwaysFail,
      delayMs: 0,
    });
    expect(outcome.ok).toBe(false);
    expect(ran).toBe(0);
  });

  it("ignores the rng when chaos is off", async () => {
    const outcome = await commitOverNetwork(() => "fine", {
      chaos: false,
      rng: alwaysFail,
      delayMs: 0,
    });
    expect(outcome).toEqual({ ok: true, value: "fine" });
  });

  it("fails at the documented rate boundary", async () => {
    const atRate = await commitOverNetwork(() => null, {
      chaos: true,
      rng: () => CHAOS_FAILURE_RATE, // not < rate → succeeds
      delayMs: 0,
    });
    expect(atRate.ok).toBe(true);
    const justUnder = await commitOverNetwork(() => null, {
      chaos: true,
      rng: () => CHAOS_FAILURE_RATE - 1e-9,
      delayMs: 0,
    });
    expect(justUnder.ok).toBe(false);
  });
});

describe("chaos-mode rollback", () => {
  it("a failed approval leaves the ledger untouched and balanced", async () => {
    const store = seededStore();
    const before = store.getState();
    const balancesBefore = selectBalances(before);

    // The exact flow the Approve button runs: approve, then initiate — all
    // of it gated behind the simulated request, which chaos fails here.
    const outcome = await commitOverNetwork(
      () => {
        const state = store.getState();
        const instant = demoNow(state);
        const approved = state.advanceTransfer("tr:seed:4", "approve", {
          actor: "priya@meridianrobotics.dev",
          now: instant,
        });
        if (!approved.ok) return approved;
        return state.advanceTransfer("tr:seed:4", "initiate", {
          actor: "priya@meridianrobotics.dev",
          now: instant,
        });
      },
      { chaos: true, rng: alwaysFail, delayMs: 0 },
    );

    expect(outcome.ok).toBe(false);
    // Rollback is the absence of a commit: same references, not repaired copies.
    expect(store.getState().transfers).toBe(before.transfers);
    expect(store.getState().entries).toBe(before.entries);
    expect(store.getState().auditLog).toBe(before.auditLog);
    expect(store.getState().transfers["tr:seed:4"].status).toBe("pending_approval");
    expect(entriesBalance(store.getState().entries)).toBe(true);
    expect(selectBalances(store.getState())).toEqual(balancesBefore);
  });

  it("the retry after a failure commits normally", async () => {
    const store = seededStore();
    const run = (rng: () => number) =>
      commitOverNetwork(
        () => {
          const state = store.getState();
          const instant = easternInstant(TODAY, "10:00");
          const approved = state.advanceTransfer("tr:seed:4", "approve", {
            actor: "priya@meridianrobotics.dev",
            now: instant,
          });
          if (!approved.ok) return approved;
          return state.advanceTransfer("tr:seed:4", "initiate", {
            actor: "priya@meridianrobotics.dev",
            now: instant,
          });
        },
        { chaos: true, rng, delayMs: 0 },
      );

    expect((await run(alwaysFail)).ok).toBe(false);
    expect(store.getState().transfers["tr:seed:4"].status).toBe("pending_approval");

    const retry = await run(alwaysSucceed);
    expect(retry.ok).toBe(true);
    const transfer = store.getState().transfers["tr:seed:4"];
    expect(transfer.status).toBe("processing");
    // Initiated before the 2 PM cutoff on a business day → settles same day.
    expect(transfer.expectedSettlementDate).toBe(TODAY);
    expect(entriesBalance(store.getState().entries)).toBe(true);
  });
});

describe("chaosEnabled", () => {
  it("only ?chaos=1 turns it on", () => {
    expect(chaosEnabled("?chaos=1")).toBe(true);
    expect(chaosEnabled("?foo=bar&chaos=1")).toBe(true);
    expect(chaosEnabled("?chaos=0")).toBe(false);
    expect(chaosEnabled("?chaos")).toBe(false);
    expect(chaosEnabled("")).toBe(false);
  });
});
