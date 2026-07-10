import { describe, expect, it } from "vitest";
import { easternInstant } from "./calendar";
import { entriesBalance } from "./journal";
import { TERM_DAYS } from "./tbills";
import {
  DUAL_APPROVAL_THRESHOLD_CENTS,
  SWEEP_CUTOFF_ET,
  approveTransfer,
  createTransferDraft,
  failTransfer,
  initiateTransfer,
  legalActions,
  rejectTransfer,
  requiresSecondApprover,
  settleTransfer,
  submitTransfer,
  type TransferContext,
} from "./transfers";
import type {
  Transfer,
  TransferAction,
  TransferBillIntent,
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

describe("dual approval", () => {
  const MAYA = "maya@meridianrobotics.dev";
  const PRIYA = "priya@meridianrobotics.dev";

  function pendingFrom(submitter: string, amountCents: bigint): Transfer {
    const drafted = unwrap(
      createTransferDraft(
        {
          id: "tr:dual",
          fromAccountId: "operating",
          toAccountId: "mmf",
          amountCents,
          memo: "dual approval test",
        },
        { now: easternInstant(MONDAY, "09:00"), actor: submitter },
      ),
    );
    return unwrap(
      submitTransfer(drafted, { now: easternInstant(MONDAY, "09:01"), actor: submitter }),
    );
  }

  it("submit stamps who initiated the transfer", () => {
    const t = pendingFrom(MAYA, 1_000_00n);
    expect(t.submittedBy).toBe(MAYA);
  });

  it("requiresSecondApprover flips strictly above $100k", () => {
    expect(DUAL_APPROVAL_THRESHOLD_CENTS).toBe(100_000_00n);
    expect(requiresSecondApprover(pendingFrom(MAYA, DUAL_APPROVAL_THRESHOLD_CENTS))).toBe(
      false,
    );
    expect(
      requiresSecondApprover(pendingFrom(MAYA, DUAL_APPROVAL_THRESHOLD_CENTS + 1n)),
    ).toBe(true);
  });

  it("blocks the submitter from approving above the threshold", () => {
    const t = pendingFrom(MAYA, DUAL_APPROVAL_THRESHOLD_CENTS + 1n);
    const result = approveTransfer(t, {
      now: easternInstant(MONDAY, "10:00"),
      actor: MAYA,
    });
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "self_approval",
        submittedBy: MAYA,
        thresholdCents: DUAL_APPROVAL_THRESHOLD_CENTS,
      },
    });
  });

  it("lets a different actor approve above the threshold, and records them", () => {
    const t = pendingFrom(MAYA, DUAL_APPROVAL_THRESHOLD_CENTS + 1n);
    const approved = unwrap(
      approveTransfer(t, { now: easternInstant(MONDAY, "10:00"), actor: PRIYA }),
    );
    expect(approved.status).toBe("approved");
    expect(approved.approvedBy).toBe(PRIYA);
    expect(approved.submittedBy).toBe(MAYA);
  });

  it("allows self-approval at or below the threshold", () => {
    const t = pendingFrom(MAYA, DUAL_APPROVAL_THRESHOLD_CENTS);
    const approved = unwrap(
      approveTransfer(t, { now: easternInstant(MONDAY, "10:00"), actor: MAYA }),
    );
    expect(approved.status).toBe("approved");
    expect(approved.approvedBy).toBe(MAYA);
  });
});

describe("the cutoff boundary, to the second", () => {
  function initiatedAtInstant(now: Date): Transfer {
    return unwrap(initiateTransfer(transferAt("approved"), { now, actor: ACTOR }, 10n ** 12n));
  }

  it("1:59:59 PM ET still settles same day", () => {
    const justBefore = new Date(easternInstant(MONDAY, "13:59").getTime() + 59_000);
    expect(initiatedAtInstant(justBefore).expectedSettlementDate).toBe(MONDAY);
  });

  it("2:00:00 PM ET exactly settles the next business day", () => {
    const atCutoff = easternInstant(MONDAY, SWEEP_CUTOFF_ET);
    expect(initiatedAtInstant(atCutoff).expectedSettlementDate).toBe("2026-03-03");
  });

  it("2:00:01 PM ET settles the next business day", () => {
    const justAfter = new Date(easternInstant(MONDAY, SWEEP_CUTOFF_ET).getTime() + 1_000);
    expect(initiatedAtInstant(justAfter).expectedSettlementDate).toBe("2026-03-03");
  });
});

describe("bill intent", () => {
  const BILL: TransferBillIntent = {
    term: "13-week",
    cusip: "912797KX8",
    faceValueCents: 101_000_00n,
    discountRate: "3.860",
    investmentRate: "3.964",
  };

  function billDraft(): Transfer {
    return unwrap(
      createTransferDraft(
        {
          id: "tr:bill",
          fromAccountId: "operating",
          toAccountId: "treasury",
          amountCents: 100_000_00n,
          memo: "ladder rung",
          bill: BILL,
        },
        at(MONDAY, "09:00"),
      ),
    );
  }

  it("rejects a bill whose face value does not exceed the price", () => {
    const result = createTransferDraft(
      {
        id: "tr:bill",
        fromAccountId: "operating",
        toAccountId: "treasury",
        amountCents: 100_000_00n,
        memo: "ladder rung",
        bill: { ...BILL, faceValueCents: 100_000_00n },
      },
      at(MONDAY, "09:00"),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_amount" } });
  });

  it("carries the intent through the whole lifecycle and opens the position at settlement", () => {
    let t = billDraft();
    expect(t.bill).toEqual(BILL);
    t = unwrap(submitTransfer(t, at(MONDAY, "09:01")));
    t = unwrap(
      approveTransfer(t, { now: easternInstant(MONDAY, "09:02"), actor: "someone-else" }),
    );
    // Initiated after the cutoff → settles Tuesday, so the position must be
    // dated Tuesday too: maturity counts from when the money moved.
    t = unwrap(initiateTransfer(t, at(MONDAY, "15:00"), 10n ** 12n));
    expect(t.expectedSettlementDate).toBe("2026-03-03");

    const result = settleTransfer(t, at("2026-03-03", "16:30"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { entries, positions, audit } = result.value;
    expect(entriesBalance(entries)).toBe(true);
    expect(positions).toHaveLength(1);
    expect(positions![0]).toMatchObject({
      id: "tb:tr:bill",
      cusip: BILL.cusip,
      term: BILL.term,
      faceValueCents: BILL.faceValueCents,
      purchasePriceCents: 100_000_00n,
      purchaseDate: "2026-03-03",
      discountRate: BILL.discountRate,
      investmentRate: BILL.investmentRate,
      status: "open",
    });
    expect(positions![0].maturityDate).toBe(
      // 2026-03-03 + 91 days
      "2026-06-02",
    );
    expect(TERM_DAYS["13-week"]).toBe(91);
    expect(audit[0].description).toContain("opened 13-week T-bill 912797KX8");
  });

  it("settling without a bill intent opens nothing", () => {
    const result = settleTransfer(
      unwrap(initiateTransfer(transferAt("approved"), at(MONDAY, "10:00"), 10n ** 12n)),
      at(MONDAY, "16:00"),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.positions).toHaveLength(0);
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
