/**
 * Domain types for the Meridian Robotics ledger simulation.
 *
 * Everything here is a plain, deeply-readonly value object. Monetary amounts
 * are integer cents as `bigint` (ARCHITECTURE.md §1) and are always positive
 * on a journal line — direction is carried by debit/credit, never by sign.
 * Timestamps are ISO instant strings; calendar dates are ISO `YYYY-MM-DD`.
 *
 * Types from the rates layer are imported from `lib/rates/types` (type-only),
 * never from `lib/rates` itself — the index is server-only and this module
 * must run in the browser.
 */

import type { BillTerm } from "@/lib/rates/types";

// ---------------------------------------------------------------------------
// Accounts

/** The four real Meridian accounts whose balances the dashboard shows. */
export type InternalAccountId =
  | "operating"
  | "payroll"
  | "treasury"
  | "mmf";

/**
 * Counterpart accounts for the external world. Double entry needs a second
 * leg for every economic event; these hold it. They are never displayed as
 * bank accounts — they exist so the books balance.
 */
export type ExternalAccountId =
  | "ext:revenue"
  | "ext:payroll"
  | "ext:vendors"
  | "ext:equity"
  | "ext:interest";

export type AccountId = InternalAccountId | ExternalAccountId;

export type AccountKind =
  | "checking"
  | "treasury"
  | "money_market"
  | "external";

export type LineDirection = "debit" | "credit";

export interface Account {
  readonly id: AccountId;
  readonly kind: AccountKind;
  readonly displayName: string;
  /** True for the four real Meridian accounts; false for counterparts. */
  readonly internal: boolean;
  /**
   * Which direction increases this account. Internal accounts are assets
   * (debit-normal); revenue/equity/interest counterparts are credit-normal.
   */
  readonly normalBalance: LineDirection;
}

// ---------------------------------------------------------------------------
// Journal

export interface JournalLine {
  readonly accountId: AccountId;
  readonly direction: LineDirection;
  /** Always positive integer cents; direction carries the sign. */
  readonly amountCents: bigint;
}

export interface JournalEntry {
  readonly id: string;
  /** Effective (posting) date, ISO `YYYY-MM-DD`. */
  readonly date: string;
  /** Instant the entry was recorded, ISO 8601. */
  readonly postedAt: string;
  readonly description: string;
  readonly lines: readonly JournalLine[];
}

// ---------------------------------------------------------------------------
// Audit trail

export type AuditKind =
  | "journal_entry"
  | "transfer_transition"
  | "demo"
  | "org"
  | "bank";

/** An audit event as produced by domain code, before the log assigns `seq`. */
export interface AuditEventInput {
  /** ISO instant. */
  readonly timestamp: string;
  /** Who did it: `"demo-user"`, `"seed:meridian"`, `"system"`, … */
  readonly actor: string;
  readonly kind: AuditKind;
  /** Human-readable, e.g. `"Transfer tr:7 approved by demo-user"`. */
  readonly description: string;
  /** The journal entry or transfer this event refers to, if any. */
  readonly refId?: string;
  /**
   * Where the action came from, when known — e.g. `"203.0.113.9 · Chrome on
   * macOS"`. Recorded for real workspaces (who did what, when, **from
   * where**); demo events omit it.
   */
  readonly source?: string;
}

/** An event in the immutable audit log. `seq` is a dense append order. */
export interface AuditEvent extends AuditEventInput {
  readonly seq: number;
}

// ---------------------------------------------------------------------------
// Transfers

export type TransferStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "processing"
  | "settled"
  | "rejected"
  | "failed";

export type TransferAction =
  | "submit"
  | "approve"
  | "reject"
  | "initiate"
  | "settle"
  | "fail";

/**
 * What a transfer intends to buy when it settles into the Treasury account.
 * Carried on the draft (the ladder builder prices it from live auctions) and
 * consumed by `settleTransfer`, which opens the matching {@link TBillPosition}
 * the day the cash actually moves.
 */
export interface TransferBillIntent {
  readonly term: BillTerm;
  readonly cusip: string;
  /** Redemption value at maturity, integer cents. */
  readonly faceValueCents: bigint;
  /** High discount rate (bank discount basis) at draft time, percent string. */
  readonly discountRate: string;
  /** Investment rate (coupon-equivalent yield) at draft time, for display. */
  readonly investmentRate: string;
}

export interface Transfer {
  readonly id: string;
  readonly fromAccountId: InternalAccountId;
  readonly toAccountId: InternalAccountId;
  /** Positive integer cents. */
  readonly amountCents: bigint;
  readonly memo: string;
  /** T-bill purchase this transfer funds, if any. */
  readonly bill?: TransferBillIntent;
  readonly status: TransferStatus;
  /** ISO instant the draft was created. */
  readonly createdAt: string;
  /** Actor who submitted the draft for approval — the initiator. */
  readonly submittedBy?: string;
  /** Actor who approved it (never the submitter above the dual-approval threshold). */
  readonly approvedBy?: string;
  /** ISO instant processing began (approved → processing). */
  readonly initiatedAt?: string;
  /**
   * ISO date the transfer is expected to settle, computed at initiation from
   * the 2 PM ET sweep cutoff (`SWEEP_CUTOFF_ET`): initiated before the cutoff
   * on a business day settles same day, otherwise next business day.
   */
  readonly expectedSettlementDate?: string;
  /** ISO instant of actual settlement. */
  readonly settledAt?: string;
  readonly rejectionReason?: string;
  readonly failureReason?: string;
}

export type TransferError =
  | {
      /** The caller's role may not move money (viewers are read-only). */
      readonly code: "forbidden";
      readonly role: string;
    }
  | {
      readonly code: "illegal_transition";
      readonly status: TransferStatus;
      readonly action: TransferAction;
    }
  | { readonly code: "invalid_amount"; readonly detail: string }
  | { readonly code: "unknown_account"; readonly accountId: string }
  | { readonly code: "transfer_not_found"; readonly transferId: string }
  | { readonly code: "same_account"; readonly accountId: InternalAccountId }
  | {
      /** Dual approval: the submitter cannot approve their own transfer. */
      readonly code: "self_approval";
      readonly submittedBy: string;
      readonly thresholdCents: bigint;
    }
  | {
      readonly code: "insufficient_funds";
      readonly accountId: InternalAccountId;
      readonly availableCents: bigint;
      readonly requestedCents: bigint;
    }
  | {
      readonly code: "not_yet_settleable";
      readonly expectedSettlementDate: string;
      readonly easternDate: string;
    };

/** What a successful transition yields: the new state plus its side records. */
export interface TransferOutcome {
  readonly transfer: Transfer;
  /** Journal entries this transition posts (only settlement posts any). */
  readonly entries: readonly JournalEntry[];
  /** Audit events describing the transition, in order. */
  readonly audit: readonly AuditEventInput[];
  /** T-bill positions this transition opens (only a bill settlement does). */
  readonly positions?: readonly TBillPosition[];
}

export type TransferResult =
  | { readonly ok: true; readonly value: TransferOutcome }
  | { readonly ok: false; readonly error: TransferError };

// ---------------------------------------------------------------------------
// T-bill positions

export interface TBillPosition {
  readonly id: string;
  readonly cusip: string;
  readonly term: BillTerm;
  /** Redemption value at maturity, integer cents. */
  readonly faceValueCents: bigint;
  /** What Meridian paid on `purchaseDate`, integer cents. */
  readonly purchasePriceCents: bigint;
  readonly purchaseDate: string;
  readonly maturityDate: string;
  /**
   * High discount rate (bank discount basis) captured from the live auction
   * data at purchase time — decimal percent string. This is the rate the
   * position accretes at; see `tbillValueOn`.
   */
  readonly discountRate: string;
  /** Investment rate (coupon-equivalent yield) at purchase, for display. */
  readonly investmentRate: string;
  readonly status: "open" | "matured";
}
