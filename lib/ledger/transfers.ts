/**
 * Transfer state machine.
 *
 *     draft → pending_approval → approved → processing → settled
 *                    ↓                          ↓
 *                 rejected                    failed
 *
 * Every transition is a pure function: given the current transfer, a context
 * (who, when), and whatever facts it needs, it returns either the new
 * transfer plus the journal entries and audit events it produces, or a typed
 * error. Nothing here touches the store — the store applies outcomes.
 *
 * Cutoff logic: a sweep initiated at or after 2 PM ET (`SWEEP_CUTOFF_ET`)
 * settles the next business day; before the cutoff on a business day it
 * settles same-day. Initiation records both when processing started
 * (`initiatedAt`, an instant) and when money is expected to move
 * (`expectedSettlementDate`, a calendar date).
 */

import { effectiveSettlementDate, formatCents } from "@/lib/money";
import { ACCOUNTS, isInternalAccountId } from "./accounts";
import { addDays, easternDate } from "./calendar";
import { simpleEntry } from "./journal";
import { TERM_DAYS } from "./tbills";
import type {
  AuditEventInput,
  TBillPosition,
  Transfer,
  TransferAction,
  TransferError,
  TransferResult,
  TransferStatus,
} from "./types";

/** Same-day settlement cutoff for sweeps, ET wall clock. */
export const SWEEP_CUTOFF_ET = "14:00";

/**
 * Above this amount a transfer needs a second pair of eyes: the actor who
 * submitted it cannot also approve it ($100,000, in integer cents).
 */
export const DUAL_APPROVAL_THRESHOLD_CENTS = 100_000_00n;

/** True when the transfer is large enough to require a second approver. */
export function requiresSecondApprover(transfer: Transfer): boolean {
  return transfer.amountCents > DUAL_APPROVAL_THRESHOLD_CENTS;
}

/** Terminal states: no action can leave them. */
export const TERMINAL_TRANSFER_STATUSES: readonly TransferStatus[] = [
  "settled",
  "rejected",
  "failed",
];

export interface TransferContext {
  readonly now: Date;
  readonly actor: string;
}

function err(error: TransferError): TransferResult {
  return { ok: false, error };
}

function transitionAudit(
  transfer: Transfer,
  ctx: TransferContext,
  description: string,
): AuditEventInput {
  return {
    timestamp: ctx.now.toISOString(),
    actor: ctx.actor,
    kind: "transfer_transition",
    description,
    refId: transfer.id,
  };
}

function guard(
  transfer: Transfer,
  action: TransferAction,
  requiredStatus: TransferStatus,
): TransferError | null {
  if (transfer.status !== requiredStatus) {
    return { code: "illegal_transition", status: transfer.status, action };
  }
  return null;
}

export interface TransferDraftInput {
  readonly id: string;
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly amountCents: bigint;
  readonly memo: string;
  /** T-bill purchase intent; settlement opens the position. */
  readonly bill?: Transfer["bill"];
}

/**
 * Create a transfer in `draft`. Validates the request itself — accounts and
 * amount — so no later transition needs to re-check them.
 */
export function createTransferDraft(
  input: TransferDraftInput,
  ctx: TransferContext,
): TransferResult {
  if (!isInternalAccountId(input.fromAccountId)) {
    return err({ code: "unknown_account", accountId: input.fromAccountId });
  }
  if (!isInternalAccountId(input.toAccountId)) {
    return err({ code: "unknown_account", accountId: input.toAccountId });
  }
  if (input.fromAccountId === input.toAccountId) {
    return err({ code: "same_account", accountId: input.fromAccountId });
  }
  if (input.amountCents <= 0n) {
    return err({
      code: "invalid_amount",
      detail: `Transfer amount must be positive, got ${input.amountCents} cents`,
    });
  }
  if (input.bill !== undefined && input.bill.faceValueCents <= input.amountCents) {
    return err({
      code: "invalid_amount",
      detail: `A bill's face value must exceed its purchase price, got face ${input.bill.faceValueCents} for price ${input.amountCents} cents`,
    });
  }
  const transfer: Transfer = Object.freeze({
    id: input.id,
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    amountCents: input.amountCents,
    memo: input.memo,
    ...(input.bill !== undefined && { bill: Object.freeze({ ...input.bill }) }),
    status: "draft",
    createdAt: ctx.now.toISOString(),
  });
  return {
    ok: true,
    value: {
      transfer,
      entries: [],
      audit: [
        transitionAudit(
          transfer,
          ctx,
          `Transfer ${transfer.id} drafted by ${ctx.actor}: ${ACCOUNTS[transfer.fromAccountId].displayName} → ${ACCOUNTS[transfer.toAccountId].displayName}`,
        ),
      ],
    },
  };
}

/** draft → pending_approval */
export function submitTransfer(
  transfer: Transfer,
  ctx: TransferContext,
): TransferResult {
  const illegal = guard(transfer, "submit", "draft");
  if (illegal) return err(illegal);
  const next = Object.freeze({
    ...transfer,
    status: "pending_approval" as const,
    submittedBy: ctx.actor,
  });
  return {
    ok: true,
    value: {
      transfer: next,
      entries: [],
      audit: [
        transitionAudit(next, ctx, `Transfer ${transfer.id} submitted for approval by ${ctx.actor}`),
      ],
    },
  };
}

/**
 * pending_approval → approved.
 *
 * Above {@link DUAL_APPROVAL_THRESHOLD_CENTS} the approver must differ from
 * the submitter — a maker-checker control, enforced here so no UI can bypass
 * it. At or below the threshold self-approval is allowed.
 */
export function approveTransfer(
  transfer: Transfer,
  ctx: TransferContext,
): TransferResult {
  const illegal = guard(transfer, "approve", "pending_approval");
  if (illegal) return err(illegal);
  if (
    requiresSecondApprover(transfer) &&
    transfer.submittedBy !== undefined &&
    transfer.submittedBy === ctx.actor
  ) {
    return err({
      code: "self_approval",
      submittedBy: transfer.submittedBy,
      thresholdCents: DUAL_APPROVAL_THRESHOLD_CENTS,
    });
  }
  const next = Object.freeze({
    ...transfer,
    status: "approved" as const,
    approvedBy: ctx.actor,
  });
  return {
    ok: true,
    value: {
      transfer: next,
      entries: [],
      audit: [transitionAudit(next, ctx, `Transfer ${transfer.id} approved by ${ctx.actor}`)],
    },
  };
}

/** pending_approval → rejected (terminal) */
export function rejectTransfer(
  transfer: Transfer,
  ctx: TransferContext,
  reason: string,
): TransferResult {
  const illegal = guard(transfer, "reject", "pending_approval");
  if (illegal) return err(illegal);
  const next = Object.freeze({
    ...transfer,
    status: "rejected" as const,
    rejectionReason: reason,
  });
  return {
    ok: true,
    value: {
      transfer: next,
      entries: [],
      audit: [
        transitionAudit(next, ctx, `Transfer ${transfer.id} rejected by ${ctx.actor}: ${reason}`),
      ],
    },
  };
}

/**
 * approved → processing.
 *
 * This is where money committing begins, so it takes the source account's
 * current available balance (derived by the caller) and refuses to overdraw.
 * On success it stamps `initiatedAt` = now and `expectedSettlementDate` from
 * the 2 PM ET cutoff.
 */
export function initiateTransfer(
  transfer: Transfer,
  ctx: TransferContext,
  availableCents: bigint,
): TransferResult {
  const illegal = guard(transfer, "initiate", "approved");
  if (illegal) return err(illegal);
  if (transfer.amountCents > availableCents) {
    return err({
      code: "insufficient_funds",
      accountId: transfer.fromAccountId,
      availableCents,
      requestedCents: transfer.amountCents,
    });
  }
  const expectedSettlementDate = effectiveSettlementDate(ctx.now, SWEEP_CUTOFF_ET);
  const initiatedAt = ctx.now.toISOString();
  const next = Object.freeze({
    ...transfer,
    status: "processing" as const,
    initiatedAt,
    expectedSettlementDate,
  });
  const sameDay = expectedSettlementDate === easternDate(ctx.now);
  return {
    ok: true,
    value: {
      transfer: next,
      entries: [],
      audit: [
        transitionAudit(
          next,
          ctx,
          `Transfer ${transfer.id} initiated by ${ctx.actor} at ${initiatedAt}; ${sameDay ? "before" : "after"} the ${SWEEP_CUTOFF_ET} ET cutoff — expected to settle ${expectedSettlementDate}`,
        ),
      ],
    },
  };
}

/**
 * processing → settled (terminal). Posts the one journal entry a transfer
 * ever produces: debit the destination, credit the source.
 *
 * Settlement cannot happen before `expectedSettlementDate` on the ET
 * calendar — attempting to settle early is a typed error, not an exception,
 * because the demo clock is user-driven.
 *
 * A transfer carrying a bill intent additionally opens the T-bill position on
 * the settlement date: the purchase price is the cash that actually moved
 * (`amountCents`, to the cent — never re-derived from the rate), and maturity
 * counts from the day the money arrived, not the day the ladder was planned.
 */
export function settleTransfer(
  transfer: Transfer,
  ctx: TransferContext,
): TransferResult {
  const illegal = guard(transfer, "settle", "processing");
  if (illegal) return err(illegal);
  // A processing transfer always has a settlement date (initiate set it), but
  // the type is optional; treat a missing one as illegal rather than crash.
  if (transfer.expectedSettlementDate === undefined) {
    return err({ code: "illegal_transition", status: transfer.status, action: "settle" });
  }
  const today = easternDate(ctx.now);
  if (today < transfer.expectedSettlementDate) {
    return err({
      code: "not_yet_settleable",
      expectedSettlementDate: transfer.expectedSettlementDate,
      easternDate: today,
    });
  }
  const settledAt = ctx.now.toISOString();
  const next = Object.freeze({
    ...transfer,
    status: "settled" as const,
    settledAt,
  });
  const entry = simpleEntry({
    id: `je:${transfer.id}:settle`,
    date: today,
    postedAt: settledAt,
    description: `Transfer settled: ${ACCOUNTS[transfer.fromAccountId].displayName} → ${ACCOUNTS[transfer.toAccountId].displayName} — ${transfer.memo}`,
    debit: transfer.toAccountId,
    credit: transfer.fromAccountId,
    amountCents: transfer.amountCents,
  });
  const positions: TBillPosition[] = [];
  if (transfer.bill !== undefined) {
    positions.push(
      Object.freeze({
        id: `tb:${transfer.id}`,
        cusip: transfer.bill.cusip,
        term: transfer.bill.term,
        faceValueCents: transfer.bill.faceValueCents,
        purchasePriceCents: transfer.amountCents,
        purchaseDate: today,
        maturityDate: addDays(today, TERM_DAYS[transfer.bill.term]),
        discountRate: transfer.bill.discountRate,
        investmentRate: transfer.bill.investmentRate,
        status: "open" as const,
      }),
    );
  }
  return {
    ok: true,
    value: {
      transfer: next,
      entries: [entry],
      audit: [
        transitionAudit(
          next,
          ctx,
          transfer.bill === undefined
            ? `Transfer ${transfer.id} settled on ${today}`
            : `Transfer ${transfer.id} settled on ${today}; opened ${transfer.bill.term} T-bill ${transfer.bill.cusip}, face ${formatCents(transfer.bill.faceValueCents)}`,
        ),
        {
          timestamp: settledAt,
          actor: ctx.actor,
          kind: "journal_entry",
          description: entry.description,
          refId: entry.id,
        },
      ],
      positions,
    },
  };
}

/** processing → failed (terminal). */
export function failTransfer(
  transfer: Transfer,
  ctx: TransferContext,
  reason: string,
): TransferResult {
  const illegal = guard(transfer, "fail", "processing");
  if (illegal) return err(illegal);
  const next = Object.freeze({
    ...transfer,
    status: "failed" as const,
    failureReason: reason,
  });
  return {
    ok: true,
    value: {
      transfer: next,
      entries: [],
      audit: [
        transitionAudit(next, ctx, `Transfer ${transfer.id} failed: ${reason}`),
      ],
    },
  };
}

/** Which actions are legal from a given status — drives the debug UI. */
export function legalActions(status: TransferStatus): readonly TransferAction[] {
  switch (status) {
    case "draft":
      return ["submit"];
    case "pending_approval":
      return ["approve", "reject"];
    case "approved":
      return ["initiate"];
    case "processing":
      return ["settle", "fail"];
    case "settled":
    case "rejected":
    case "failed":
      return [];
  }
}
