import { describe, expect, it } from "vitest";
import { easternInstant } from "./calendar";
import { entriesBalance } from "./journal";
import {
  SWEEP_CUTOFF_ET,
  approveTransfer,
  createTransferDraft,
  failTransfer,
  initiateTransfer,
  legalActions,
  rejectTransfer,
  settleTransfer,
  submitTransfer,
  type TransferContext,
} from "./transfers";
import type {
  Transfer,
  TransferAction,
  TransferResult,
  TransferStatus,
} from "./types";

const ACTOR = "test-user";
// 2026-03-02 is a plain Monday, nowhere near a holiday or DST change.
const MONDAY = "2026-03-02";

function at(date: string, time: string): TransferContext {
  return { now: easternInstant(date, time), actor: ACTOR };
}

function unwrap(result: TransferResult): Transfer {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
  return result.value.transfer;
}

function draft(amountCents = 25_000_00n): Transfer {
  return unwrap(
    createTransferDraft(
      {
        id: "tr:test",
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents,
        memo: "test sweep",
      },
      at(MONDAY, "09:00"),
    ),
  );
}

/** Walk a fresh transfer to the given status via legal transitions. */
function transferAt(status: TransferStatus): Transfer {
  let t = draft();
  if (status === "draft") return t;
  t = unwrap(submitTransfer(t, at(MONDAY, "09:01")));
  if (status === "pending_approval") return t;
  if (status === "rejected") {
    return unwrap(rejectTransfer(t, at(MONDAY, "09:02"), "no"));
  }
  t = unwrap(approveTransfer(t, at(MONDAY, "09:02")));
  if (status === "approved") return t;
  t = unwrap(initiateTransfer(t, at(MONDAY, "10:00"), 10n ** 12n));
  if (status === "processing") return t;
  if (status === "failed") {
    return unwrap(failTransfer(t, at(MONDAY, "11:00"), "wire bounced"));
  }
  return unwrap(settleTransfer(t, at(MONDAY, "16:00")));
}

function applyAction(t: Transfer, action: TransferAction): TransferResult {
  switch (action) {
    case "submit":
      return submitTransfer(t, at(MONDAY, "12:00"));
    case "approve":
      return approveTransfer(t, at(MONDAY, "12:00"));
    case "reject":
      return rejectTransfer(t, at(MONDAY, "12:00"), "reason");
    case "initiate":
      return initiateTransfer(t, at(MONDAY, "10:00"), 10n ** 12n);
    case "settle":
      return settleTransfer(t, at(MONDAY, "16:00"));
    case "fail":
      return failTransfer(t, at(MONDAY, "12:00"), "reason");
  }
}

const ALL_STATUSES: readonly TransferStatus[] = [
  "draft",
  "pending_approval",
  "approved",
  "processing",
  "settled",
  "rejected",
  "failed",
];
const ALL_ACTIONS: readonly TransferAction[] = [
  "submit",
  "approve",
  "reject",
  "initiate",
  "settle",
  "fail",
];

describe("createTransferDraft", () => {
  it("validates accounts and amount", () => {
    const ctx = at(MONDAY, "09:00");
    const bad = (input: Parameters<typeof createTransferDraft>[0]) => {
      const result = createTransferDraft(input, ctx);
      expect(result.ok).toBe(false);
      return result.ok ? undefined : result.error;
    };
    expect(
      bad({ id: "t", fromAccountId: "nope", toAccountId: "mmf", amountCents: 1n, memo: "" }),
    ).toMatchObject({ code: "unknown_account", accountId: "nope" });
    expect(
      bad({ id: "t", fromAccountId: "operating", toAccountId: "ext:revenue", amountCents: 1n, memo: "" }),
    ).toMatchObject({ code: "unknown_account", accountId: "ext:revenue" });
    expect(
      bad({ id: "t", fromAccountId: "mmf", toAccountId: "mmf", amountCents: 1n, memo: "" }),
    ).toMatchObject({ code: "same_account", accountId: "mmf" });
    expect(
      bad({ id: "t", fromAccountId: "operating", toAccountId: "mmf", amountCents: 0n, memo: "" }),
    ).toMatchObject({ code: "invalid_amount" });
  });

  it("creates a frozen draft with an audit event and no entries", () => {
    const result = createTransferDraft(
      {
        id: "tr:test",
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: 100n,
        memo: "m",
      },
      at(MONDAY, "09:00"),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.transfer.status).toBe("draft");
    expect(Object.isFrozen(result.value.transfer)).toBe(true);
    expect(result.value.entries).toHaveLength(0);
    expect(result.value.audit).toHaveLength(1);
    expect(result.value.audit[0].kind).toBe("transfer_transition");
    expect(result.value.audit[0].refId).toBe("tr:test");
  });
});

describe("state machine legality", () => {
  it("rejects every action that legalActions does not list, allows every one it does", () => {
    for (const status of ALL_STATUSES) {
      const legal = legalActions(status);
      for (const action of ALL_ACTIONS) {
        const result = applyAction(transferAt(status), action);
        if (legal.includes(action)) {
          expect(result.ok, `${status} --${action}→ should be legal`).toBe(true);
        } else {
          expect(result.ok, `${status} --${action}→ should be illegal`).toBe(false);
          if (!result.ok) {
            expect(result.error).toEqual({
              code: "illegal_transition",
              status,
              action,
            });
          }
        }
      }
    }
  });

  it("terminal states allow nothing", () => {
    for (const status of ["settled", "rejected", "failed"] as const) {
      expect(legalActions(status)).toHaveLength(0);
    }
  });
});

describe("initiate: the 2 PM ET cutoff", () => {
  function initiatedAt(date: string, time: string): Transfer {
    return unwrap(initiateTransfer(transferAt("approved"), at(date, time), 10n ** 12n));
  }

  it("before the cutoff on a business day settles same day", () => {
    const t = initiatedAt(MONDAY, "13:59");
    expect(t.expectedSettlementDate).toBe(MONDAY);
    expect(t.initiatedAt).toBe(easternInstant(MONDAY, "13:59").toISOString());
  });

  it("at the cutoff exactly settles next business day", () => {
    expect(SWEEP_CUTOFF_ET).toBe("14:00");
    const t = initiatedAt(MONDAY, "14:00");
    expect(t.expectedSettlementDate).toBe("2026-03-03");
  });

  it("Friday after the cutoff settles Monday", () => {
    const t = initiatedAt("2026-03-06", "15:30");
    expect(t.expectedSettlementDate).toBe("2026-03-09");
  });

  it("skips holidays: Thursday after cutoff before Juneteenth Friday settles Monday", () => {
    // 2026-06-19 (Friday) is a Federal Reserve holiday.
    const t = initiatedAt("2026-06-18", "14:01");
    expect(t.expectedSettlementDate).toBe("2026-06-22");
  });

  it("on a weekend settles next business day even before the cutoff", () => {
    const t = initiatedAt("2026-03-07", "10:00"); // Saturday
    expect(t.expectedSettlementDate).toBe("2026-03-09");
  });

  it("records both the initiation instant and the expected settlement date", () => {
    const t = initiatedAt("2026-03-06", "15:30");
    expect(t.initiatedAt).toBe(easternInstant("2026-03-06", "15:30").toISOString());
    expect(t.expectedSettlementDate).toBe("2026-03-09");
    expect(t.status).toBe("processing");
  });

  it("refuses to overdraw the source account", () => {
    const result = initiateTransfer(transferAt("approved"), at(MONDAY, "10:00"), 100n);
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "insufficient_funds",
        accountId: "operating",
        availableCents: 100n,
        requestedCents: 25_000_00n,
      },
    });
  });
});

describe("settle", () => {
  it("cannot happen before the expected settlement date", () => {
    // Initiated Monday after the cutoff → expected Tuesday.
    const t = unwrap(initiateTransfer(transferAt("approved"), at(MONDAY, "15:00"), 10n ** 12n));
    const early = settleTransfer(t, at(MONDAY, "17:00"));
    expect(early).toMatchObject({
      ok: false,
      error: {
        code: "not_yet_settleable",
        expectedSettlementDate: "2026-03-03",
        easternDate: MONDAY,
      },
    });
    const onTime = settleTransfer(t, at("2026-03-03", "09:00"));
    expect(onTime.ok).toBe(true);
  });

  it("compares dates on the ET calendar, not UTC", () => {
    const t = unwrap(initiateTransfer(transferAt("approved"), at(MONDAY, "15:00"), 10n ** 12n));
    // 2026-03-03T02:00Z is still Monday evening in New York.
    const stillMondayInET = settleTransfer(t, {
      now: new Date("2026-03-03T02:00:00.000Z"),
      actor: ACTOR,
    });
    expect(stillMondayInET).toMatchObject({
      ok: false,
      error: { code: "not_yet_settleable", easternDate: MONDAY },
    });
  });

  it("posts exactly one balanced entry: debit destination, credit source", () => {
    const t = unwrap(initiateTransfer(transferAt("approved"), at(MONDAY, "10:00"), 10n ** 12n));
    const result = settleTransfer(t, at(MONDAY, "16:00"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { transfer, entries, audit } = result.value;
    expect(transfer.status).toBe("settled");
    expect(transfer.settledAt).toBe(easternInstant(MONDAY, "16:00").toISOString());
    expect(entries).toHaveLength(1);
    expect(entriesBalance(entries)).toBe(true);
    expect(entries[0].id).toBe("je:tr:test:settle");
    expect(entries[0].date).toBe(MONDAY);
    expect(entries[0].lines).toEqual([
      { accountId: "mmf", direction: "debit", amountCents: 25_000_00n },
      { accountId: "operating", direction: "credit", amountCents: 25_000_00n },
    ]);
    // One event for the transition, one for the journal entry.
    expect(audit.map((event) => event.kind)).toEqual([
      "transfer_transition",
      "journal_entry",
    ]);
  });

  it("treats a processing transfer missing its settlement date as illegal", () => {
    const mangled = { ...transferAt("processing"), expectedSettlementDate: undefined };
    const result = settleTransfer(mangled, at("2026-03-04", "09:00"));
    expect(result).toMatchObject({ ok: false, error: { code: "illegal_transition" } });
  });
});

describe("reject / fail record their reasons", () => {
  it("keeps the rejection reason", () => {
    const t = unwrap(
      rejectTransfer(transferAt("pending_approval"), at(MONDAY, "12:00"), "duplicate request"),
    );
    expect(t.status).toBe("rejected");
    expect(t.rejectionReason).toBe("duplicate request");
  });

  it("keeps the failure reason", () => {
    const t = unwrap(
      failTransfer(transferAt("processing"), at(MONDAY, "12:00"), "beneficiary bank returned the wire"),
    );
    expect(t.status).toBe("failed");
    expect(t.failureReason).toBe("beneficiary bank returned the wire");
  });
});
