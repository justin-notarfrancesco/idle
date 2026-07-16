import { describe, expect, it } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { createDemoLedgerBackend } from "./backend";
import { easternInstant } from "./calendar";
import type { SeedRates } from "./seed";
import { createLedgerStore, selectBalances } from "./store";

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

function seededBackend() {
  const store = createLedgerStore({ storage: memoryStorage() });
  store.getState().resetDemo(RATES, { seed: 7, endDate: END });
  return { store, backend: createDemoLedgerBackend(store) };
}

describe("createDemoLedgerBackend", () => {
  it("exposes the store's facts through the shared snapshot shape", async () => {
    const { store, backend } = seededBackend();
    const snapshot = await backend.getSnapshot();
    const state = store.getState();
    expect(snapshot.entries).toBe(state.entries);
    expect(snapshot.auditLog).toBe(state.auditLog);
    expect(snapshot.transfers).toBe(state.transfers);
    expect(snapshot.positions).toBe(state.positions);
  });

  it("derives balances identically to the store selector", async () => {
    const { store, backend } = seededBackend();
    expect(await backend.getBalances()).toEqual(selectBalances(store.getState()));
  });

  it("routes transfer creation and transitions into the store", async () => {
    const { store, backend } = seededBackend();
    const draft = await backend.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: 50_000_00n,
        memo: "Sweep via backend interface",
      },
      { now: easternInstant(TODAY, "10:00") },
    );
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    const id = draft.value.transfer.id;

    const submitted = await backend.advanceTransfer(id, "submit", {
      now: easternInstant(TODAY, "10:01"),
    });
    expect(submitted.ok).toBe(true);
    expect(store.getState().transfers[id].status).toBe("pending_approval");
  });

  it("surfaces typed domain errors unchanged", async () => {
    const { backend } = seededBackend();
    const missing = await backend.advanceTransfer("tr:nope", "submit");
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.error).toEqual({
      code: "transfer_not_found",
      transferId: "tr:nope",
    });
  });
});
