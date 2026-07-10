import { describe, expect, it } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { easternInstant } from "./calendar";
import { entriesBalance } from "./journal";
import type { SeedRates } from "./seed";
import { createLedgerStore, selectBalances, selectTreasuryValue } from "./store";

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
// The first business day after END — when the demo user acts.
const TODAY = "2026-07-10";

function memoryStorage(): StateStorage & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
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

describe("resetDemo", () => {
  it("starts empty and populates deterministically on reset", () => {
    const store = createLedgerStore({ storage: memoryStorage() });
    expect(store.getState().seededAt).toBeNull();
    expect(store.getState().entries).toHaveLength(0);

    store.getState().resetDemo(RATES, { seed: 7, endDate: END });
    const first = store.getState();
    expect(first.seededAt).not.toBeNull();
    expect(first.entries.length).toBeGreaterThan(50);
    expect(entriesBalance(first.entries)).toBe(true);

    // Interact, then reset: history comes back identical for the same seed.
    first.createTransfer(
      { fromAccountId: "operating", toAccountId: "mmf", amountCents: 1n, memo: "x" },
      { now: easternInstant(TODAY, "10:00") },
    );
    store.getState().resetDemo(RATES, { seed: 7, endDate: END });
    expect(store.getState().entries).toEqual(first.entries);
    expect(store.getState().transfers).toEqual(first.transfers);
    expect(store.getState().nextTransferSeq).toBe(1);
  });
});

describe("createTransfer / advanceTransfer", () => {
  it("walks a transfer through the full lifecycle and posts the entry", () => {
    const store = seededStore();
    const { createTransfer, advanceTransfer } = store.getState();
    const before = selectBalances(store.getState());

    const created = createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: 250_000_00n,
        memo: "manual sweep",
      },
      { now: easternInstant(TODAY, "09:30"), actor: "cfo" },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.value.transfer.id;
    expect(id).toBe("tr:1");
    expect(store.getState().transfers[id].status).toBe("draft");

    for (const [action, time] of [
      ["submit", "09:31"],
      ["approve", "09:45"],
      ["initiate", "10:00"],
      ["settle", "16:00"],
    ] as const) {
      const result = advanceTransfer(id, action, {
        now: easternInstant(TODAY, time),
      });
      expect(result.ok, `${action} should succeed`).toBe(true);
    }

    const state = store.getState();
    expect(state.transfers[id].status).toBe("settled");
    expect(state.transfers[id].expectedSettlementDate).toBe(TODAY);
    const after = selectBalances(state);
    expect(after.operating).toBe(before.operating - 250_000_00n);
    expect(after.mmf).toBe(before.mmf + 250_000_00n);
    expect(entriesBalance(state.entries)).toBe(true);
    // Audit log picked up the transitions and stayed dense.
    state.auditLog.forEach((event, index) => expect(event.seq).toBe(index));
  });

  it("returns typed errors and leaves state untouched on illegal actions", () => {
    const store = seededStore();
    const snapshot = store.getState();

    const missing = store.getState().advanceTransfer("tr:999", "approve");
    expect(missing).toMatchObject({
      ok: false,
      error: { code: "transfer_not_found", transferId: "tr:999" },
    });

    // tr:seed:4 is pending_approval — settling it is illegal.
    const illegal = store.getState().advanceTransfer("tr:seed:4", "settle", {
      now: easternInstant(TODAY, "10:00"),
    });
    expect(illegal).toMatchObject({
      ok: false,
      error: { code: "illegal_transition", status: "pending_approval", action: "settle" },
    });

    expect(store.getState().entries).toBe(snapshot.entries);
    expect(store.getState().auditLog).toBe(snapshot.auditLog);
    expect(store.getState().transfers).toBe(snapshot.transfers);
  });

  it("rejects the seeded pending transfer with a reason", () => {
    const store = seededStore();
    const result = store.getState().advanceTransfer("tr:seed:4", "reject", {
      now: easternInstant(TODAY, "11:00"),
      actor: "cfo",
      reason: "not this quarter",
    });
    expect(result.ok).toBe(true);
    expect(store.getState().transfers["tr:seed:4"].rejectionReason).toBe(
      "not this quarter",
    );
  });

  it("does not consume a sequence number when validation fails", () => {
    const store = seededStore();
    const bad = store.getState().createTransfer(
      { fromAccountId: "mmf", toAccountId: "mmf", amountCents: 1n, memo: "" },
      { now: easternInstant(TODAY, "10:00") },
    );
    expect(bad.ok).toBe(false);
    expect(store.getState().nextTransferSeq).toBe(1);
  });

  it("blocks initiation beyond the derived available balance", () => {
    const store = seededStore();
    const balances = selectBalances(store.getState());
    const created = store.getState().createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "treasury",
        amountCents: balances.operating + 1n,
        memo: "too big",
      },
      { now: easternInstant(TODAY, "10:00") },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.value.transfer.id;
    store.getState().advanceTransfer(id, "submit", { now: easternInstant(TODAY, "10:01") });
    store.getState().advanceTransfer(id, "approve", { now: easternInstant(TODAY, "10:02") });
    const result = store.getState().advanceTransfer(id, "initiate", {
      now: easternInstant(TODAY, "10:03"),
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "insufficient_funds", accountId: "operating" },
    });
  });

  it("uses wall-clock defaults when no context is given", () => {
    const store = seededStore();
    const result = store.getState().createTransfer({
      fromAccountId: "operating",
      toAccountId: "mmf",
      amountCents: 1n,
      memo: "defaults",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(store.getState().auditLog.at(-1)?.actor).toBe("demo-user");
    const failed = store.getState().advanceTransfer("tr:seed:4", "reject");
    expect(failed.ok).toBe(true);
    expect(store.getState().transfers["tr:seed:4"].rejectionReason).toBe(
      "No reason given",
    );
  });
});

describe("persistence", () => {
  it("round-trips bigint cents through storage", async () => {
    const storage = memoryStorage();
    const first = createLedgerStore({ storage, name: "test-ledger" });
    first.getState().resetDemo(RATES, { seed: 7, endDate: END });
    const persisted = first.getState();

    const second = createLedgerStore({ storage, name: "test-ledger" });
    expect(second.getState().seededAt).toBeNull(); // skipHydration
    await second.persist.rehydrate();

    const revived = second.getState();
    expect(revived.seededAt).toBe(persisted.seededAt);
    expect(revived.entries).toEqual(persisted.entries);
    expect(revived.transfers).toEqual(persisted.transfers);
    expect(revived.positions).toEqual(persisted.positions);
    expect(typeof revived.entries[0].lines[0].amountCents).toBe("bigint");
    expect(selectBalances(revived)).toEqual(selectBalances(persisted));
  });
});

describe("selectTreasuryValue", () => {
  it("marks open positions to model and excludes matured ones", () => {
    const store = seededStore();
    const { positions } = store.getState();
    const open = positions.filter((p) => p.status === "open");
    expect(open.length).toBeGreaterThan(0);
    expect(open.length).toBeLessThan(positions.length);

    const { valueCents, accruedCents } = selectTreasuryValue(store.getState(), END);
    const cost = open.reduce((sum, p) => sum + p.purchasePriceCents, 0n);
    const face = open.reduce((sum, p) => sum + p.faceValueCents, 0n);
    expect(valueCents - accruedCents).toBe(cost);
    expect(valueCents).toBeGreaterThanOrEqual(cost);
    expect(valueCents).toBeLessThanOrEqual(face);
  });
});
