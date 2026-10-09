import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { buildActivityRows } from "@/lib/analysis/activity";
import { easternInstant } from "./calendar";
import { entriesBalance } from "./journal";
import type { SeedRates } from "./seed";
import {
  createLedgerStore,
  demoNow,
  isPersistedLedgerHealthy,
  selectBalances,
  selectClockSchedule,
  selectTreasuryValue,
} from "./store";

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

// advanceClock and demoNow read the real clock. Pin it to TODAY so the seeded
// bills (e.g. tb:seed:3, maturing 2026-08-26) aren't already due in real time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(easternInstant(TODAY, "09:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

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

    // $250k is above the dual-approval threshold: the approver must differ
    // from the submitter.
    for (const [action, time, actor] of [
      ["submit", "09:31", "cfo"],
      ["approve", "09:45", "controller"],
      ["initiate", "10:00", "cfo"],
      ["settle", "16:00", "system"],
    ] as const) {
      const result = advanceTransfer(id, action, {
        now: easternInstant(TODAY, time),
        actor,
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
    store.getState().advanceTransfer(id, "submit", {
      now: easternInstant(TODAY, "10:01"),
      actor: "controller",
    });
    store.getState().advanceTransfer(id, "approve", {
      now: easternInstant(TODAY, "10:02"),
      actor: "cfo",
    });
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

/** ms to advance so the demo clock lands just past `date`'s banking day. */
function msUntilEndOf(store: ReturnType<typeof seededStore>, date: string): number {
  const target = easternInstant(date, "17:00").getTime();
  return Math.max(0, target - demoNow(store.getState()).getTime());
}

/** Walk a fresh bill transfer to `processing`, initiated after the cutoff. */
function processingBillTransfer(store: ReturnType<typeof seededStore>): string {
  const created = store.getState().createTransfer(
    {
      fromAccountId: "operating",
      toAccountId: "treasury",
      amountCents: 500_000_00n,
      memo: "ladder rung — 4-week",
      bill: {
        term: "4-week",
        cusip: "912797TEST",
        faceValueCents: 501_500_00n,
        discountRate: "3.860",
        investmentRate: "3.964",
      },
    },
    { now: easternInstant(TODAY, "15:01"), actor: "controller" },
  );
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error("unreachable");
  const id = created.value.transfer.id;
  for (const [action, actor] of [
    ["submit", "controller"],
    ["approve", "cfo"],
    ["initiate", "cfo"],
  ] as const) {
    const result = store.getState().advanceTransfer(id, action, {
      now: easternInstant(TODAY, "15:02"),
      actor,
    });
    expect(result.ok, `${action} should succeed`).toBe(true);
  }
  return id;
}

describe("advanceClock", () => {
  it("only ever moves the clock forward", () => {
    const store = seededStore();
    store.getState().advanceClock(-60_000);
    expect(store.getState().clockOffsetMs).toBe(0);
    store.getState().advanceClock(60_000);
    expect(store.getState().clockOffsetMs).toBe(60_000);
  });

  it("settles a due transfer, opens its bill position, then matures it — books balanced throughout", () => {
    const store = seededStore();
    const id = processingBillTransfer(store);
    const expected = store.getState().transfers[id].expectedSettlementDate!;

    // The settlement (and later the maturity) appear on the schedule.
    expect(selectClockSchedule(store.getState())).toContainEqual({
      date: expected,
      kind: "settlement",
      refId: id,
    });

    // Advancing to just past the settlement day settles it and opens the bill.
    const report = store.getState().advanceClock(msUntilEndOf(store, expected));
    expect(report.settledTransferIds).toContain(id);
    const settled = store.getState().transfers[id];
    expect(settled.status).toBe("settled");
    const position = store.getState().positions.find((p) => p.id === `tb:${id}`);
    expect(position).toMatchObject({
      status: "open",
      purchaseDate: expected,
      purchasePriceCents: 500_000_00n,
      faceValueCents: 501_500_00n,
    });
    expect(entriesBalance(store.getState().entries)).toBe(true);

    // Advancing past maturity redeems it: face lands in Operating, the
    // position closes, and the maturity entry keeps the books balanced.
    const before = selectBalances(store.getState());
    const report2 = store.getState().advanceClock(
      msUntilEndOf(store, position!.maturityDate),
    );
    expect(report2.maturedPositionIds).toContain(position!.id);
    const after = selectBalances(store.getState());
    expect(after.operating).toBe(before.operating + 501_500_00n);
    expect(after.treasury).toBe(before.treasury - 500_000_00n);
    expect(
      store.getState().positions.find((p) => p.id === position!.id)?.status,
    ).toBe("matured");
    expect(entriesBalance(store.getState().entries)).toBe(true);
    // The audit log stayed dense and chronological events were appended.
    store.getState().auditLog.forEach((event, index) => expect(event.seq).toBe(index));
  });

  it("one big jump processes the settlement AND the maturity it enables", () => {
    const store = seededStore();
    const id = processingBillTransfer(store);
    const expected = store.getState().transfers[id].expectedSettlementDate!;
    // 4-week bill: settlement + 28 days, all inside a single 40-day jump.
    const target = easternInstant(expected, "17:00").getTime() + 40 * 86_400_000;
    const report = store.getState().advanceClock(
      target - demoNow(store.getState()).getTime(),
    );
    expect(report.settledTransferIds).toContain(id);
    expect(report.maturedPositionIds).toContain(`tb:${id}`);
    expect(entriesBalance(store.getState().entries)).toBe(true);
    // Settlement was stamped on its banking day, not on the jump target day.
    const settleEntry = store.getState().entries.find((e) => e.id === `je:${id}:settle`);
    expect(settleEntry?.date).toBe(expected);
    const matureEntry = store
      .getState()
      .entries.find((e) => e.id === `je:tb:${id}:mature`);
    expect(matureEntry?.date).toBe(
      store.getState().positions.find((p) => p.id === `tb:${id}`)!.maturityDate,
    );
  });

  it("does nothing when nothing is due", () => {
    const store = seededStore();
    const before = store.getState();
    const report = store.getState().advanceClock(0);
    expect(report.settledTransferIds).toHaveLength(0);
    expect(report.maturedPositionIds).toHaveLength(0);
    expect(store.getState().entries).toBe(before.entries);
  });

  it("resetDemo rewinds the demo clock to real time", () => {
    const store = seededStore();
    store.getState().advanceClock(86_400_000);
    expect(store.getState().clockOffsetMs).toBeGreaterThan(0);
    store.getState().resetDemo(RATES, { seed: 7, endDate: END });
    expect(store.getState().clockOffsetMs).toBe(0);
  });

  it("demoNow reflects the offset", () => {
    const store = seededStore();
    const skew = demoNow(store.getState()).getTime() - Date.now();
    expect(Math.abs(skew)).toBeLessThan(1_000);
    store.getState().advanceClock(3_600_000);
    const skewAfter = demoNow(store.getState()).getTime() - Date.now();
    expect(skewAfter).toBeGreaterThan(3_599_000);
  });
});

describe("advanceDemo", () => {
  const DAY = 86_400_000;

  it("settles what came due AND writes the skipped days' recurring activity", () => {
    const store = seededStore();
    const id = processingBillTransfer(store);
    const expected = store.getState().transfers[id].expectedSettlementDate!;
    const before = store.getState().entries.length;

    // Two weeks past the settlement date: the transfer settles and the
    // skipped days carry payroll/vendor/revenue texture, not silence.
    const report = store
      .getState()
      .advanceDemo(msUntilEndOf(store, expected) + 14 * DAY, RATES);

    expect(report.settledTransferIds).toContain(id);
    expect(report.activityEntryCount).toBeGreaterThan(0);
    // Every entry is accounted for: one per settlement, one per maturity,
    // plus the recurring activity — nothing posts outside the report.
    expect(store.getState().entries.length).toBe(
      before +
        report.activityEntryCount +
        report.settledTransferIds.length +
        report.maturedPositionIds.length,
    );
    expect(entriesBalance(store.getState().entries)).toBe(true);

    // The books stayed alive across the jump: at least one recurring event
    // (revenue, payroll, a vendor bill, or a dividend) landed in the window.
    const appended = store.getState().entries.slice(before);
    expect(
      appended.some((e) =>
        /Pilot revenue|payroll|Amazon Web Services|Vouch|SaaS batch|rent|dividend|Liquidity sweep/.test(
          e.description,
        ),
      ),
    ).toBe(true);
  });

  it("keeps the audit log in reload order: the days' activity, then settlements", () => {
    const store = seededStore();
    const id = processingBillTransfer(store);
    const expected = store.getState().transfers[id].expectedSettlementDate!;

    store.getState().advanceDemo(msUntilEndOf(store, expected) + 14 * DAY, RATES);

    const log = store.getState().auditLog;
    log.forEach((event, index) => expect(event.seq).toBe(index));
    const caughtUp = log.findIndex(
      (e) => e.kind === "demo" && /caught up/.test(e.description),
    );
    const settledAt = log.findIndex((e) => new RegExp(`${id}.*settled`).test(e.description));
    expect(caughtUp).toBeGreaterThanOrEqual(0);
    expect(settledAt).toBeGreaterThan(caughtUp);
  });

  it("a maturity caught up late still reads in date order in the activity feed", () => {
    const store = seededStore();
    const id = processingBillTransfer(store);
    const expected = store.getState().transfers[id].expectedSettlementDate!;
    // 4-week bill: it matures inside the jump, with weeks of activity after.
    store.getState().advanceDemo(msUntilEndOf(store, expected) + 40 * DAY, RATES);

    const state = store.getState();
    const matureId = `je:tb:${id}:mature`;
    const maturity = state.entries.find((e) => e.id === matureId)!;
    expect(maturity).toBeDefined();
    // The scenario under test: a later-dated entry was logged *before* the
    // maturity, because catch-up writes the days' activity first.
    const logIndex = (entryId: string) =>
      state.auditLog.findIndex((e) => e.refId === entryId);
    const laterEntry = state.entries.find(
      (e) => e.date > maturity.date && logIndex(e.id) < logIndex(matureId),
    );
    expect(laterEntry).toBeDefined();

    // The feed puts the later-dated entry above the maturity anyway.
    const rows = buildActivityRows(state);
    const rowIndex = (entryId: string) => rows.findIndex((r) => r.entry?.id === entryId);
    expect(rowIndex(laterEntry!.id)).toBeLessThan(rowIndex(matureId));
    // And no journal row sits above a row with a later posting date.
    const dates = rows.filter((r) => r.entry !== undefined).map((r) => r.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("moves the clock like advanceClock: forward only, never backward", () => {
    const store = seededStore();
    store.getState().advanceDemo(-60_000, RATES);
    expect(store.getState().clockOffsetMs).toBe(0);
    store.getState().advanceDemo(60_000, RATES);
    expect(store.getState().clockOffsetMs).toBe(60_000);
  });

  it("reports an empty advance on an unseeded store and changes nothing", () => {
    const store = createLedgerStore({ storage: memoryStorage() });
    const report = store.getState().advanceDemo(7 * DAY, RATES);
    expect(report).toEqual({
      settledTransferIds: [],
      maturedPositionIds: [],
      activityEntryCount: 0,
    });
    expect(store.getState().entries).toHaveLength(0);
    expect(store.getState().clockOffsetMs).toBe(0);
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

  it("round-trips the demo clock offset", async () => {
    const storage = memoryStorage();
    const first = createLedgerStore({ storage, name: "test-ledger" });
    first.getState().resetDemo(RATES, { seed: 7, endDate: END });
    first.getState().advanceClock(86_400_000);

    const second = createLedgerStore({ storage, name: "test-ledger" });
    await second.persist.rehydrate();
    expect(second.getState().clockOffsetMs).toBe(86_400_000);
  });

  it("migrates a v1 blob by starting its demo clock at real time", async () => {
    const storage = memoryStorage();
    const first = createLedgerStore({ storage, name: "test-ledger" });
    first.getState().resetDemo(RATES, { seed: 7, endDate: END });
    // Rewrite the blob the way a v1 client left it: no clock, version 1.
    const blob = JSON.parse(storage.data.get("test-ledger")!) as {
      state: Record<string, unknown>;
      version: number;
    };
    delete blob.state.clockOffsetMs;
    blob.version = 1;
    storage.data.set("test-ledger", JSON.stringify(blob));

    const second = createLedgerStore({ storage, name: "test-ledger" });
    await second.persist.rehydrate();
    expect(second.getState().clockOffsetMs).toBe(0);
    expect(second.getState().entries.length).toBeGreaterThan(50);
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

describe("isPersistedLedgerHealthy", () => {
  /** A real persisted blob, produced by the store's own serializer. */
  function persistedBlob(): string {
    const storage = memoryStorage();
    const store = createLedgerStore({ storage, name: "test-ledger" });
    store.getState().resetDemo(RATES, { seed: 7, endDate: END });
    return storage.data.get("test-ledger")!;
  }

  it("accepts what the store itself wrote", () => {
    expect(isPersistedLedgerHealthy(persistedBlob())).toBe(true);
  });

  it("accepts an explicitly empty (never-seeded) blob", () => {
    const storage = memoryStorage();
    createLedgerStore({ storage, name: "test-ledger" });
    // Nothing seeded — simulate zustand having written the empty state.
    const blob = JSON.stringify({ state: { seededAt: null }, version: 2 });
    expect(isPersistedLedgerHealthy(blob)).toBe(true);
  });

  it("rejects unparseable JSON and non-object roots", () => {
    expect(isPersistedLedgerHealthy("{not json")).toBe(false);
    expect(isPersistedLedgerHealthy('"a string"')).toBe(false);
    expect(isPersistedLedgerHealthy("null")).toBe(false);
    expect(isPersistedLedgerHealthy('{"state":null,"version":2}')).toBe(false);
  });

  it("rejects a seeded blob with mangled collections", () => {
    const blob = JSON.parse(persistedBlob()) as {
      state: Record<string, unknown>;
      version: number;
    };
    const mutate = (patch: Record<string, unknown>) =>
      JSON.stringify({ ...blob, state: { ...blob.state, ...patch } });
    expect(isPersistedLedgerHealthy(mutate({ entries: "oops" }))).toBe(false);
    expect(isPersistedLedgerHealthy(mutate({ auditLog: 42 }))).toBe(false);
    expect(isPersistedLedgerHealthy(mutate({ transfers: null }))).toBe(false);
    expect(isPersistedLedgerHealthy(mutate({ positions: {} }))).toBe(false);
  });

  it("rejects entries whose cents did not survive as bigint", () => {
    // A blob written without the replacer: amounts land as raw strings.
    const broken = JSON.stringify({
      version: 2,
      state: {
        seededAt: "2026-07-10T00:00:00.000Z",
        entries: [
          {
            id: "je:1",
            date: "2026-07-09",
            lines: [{ accountId: "operating", direction: "debit", amountCents: "500" }],
          },
        ],
        auditLog: [],
        transfers: {},
        positions: [],
      },
    });
    expect(isPersistedLedgerHealthy(broken)).toBe(false);
  });
});
