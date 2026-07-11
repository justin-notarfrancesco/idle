/**
 * Public entry point for the ledger simulation. Client-safe: nothing in this
 * module (or its imports) touches server-only code — rate types come from
 * `lib/rates/types`, never the server-only `lib/rates` index.
 */

export {
  ACCOUNTS,
  ACCOUNT_IDS,
  INTERNAL_ACCOUNT_IDS,
  deriveBalances,
  isAccountId,
  isInternalAccountId,
} from "./accounts";

export {
  entriesBalance,
  journalEntry,
  simpleEntry,
  totalCredits,
  totalDebits,
  type JournalEntryInput,
  type JournalLineInput,
} from "./journal";

export { appendAudit, journalAudit } from "./audit";

export {
  DUAL_APPROVAL_THRESHOLD_CENTS,
  SWEEP_CUTOFF_ET,
  TERMINAL_TRANSFER_STATUSES,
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
  type TransferDraftInput,
} from "./transfers";

export {
  TERM_DAYS,
  purchaseTBill,
  tbillInterest,
  tbillValueOn,
  type TBillPurchaseInput,
  type TBillQuote,
} from "./tbills";

export {
  generateSeedData,
  type SeedData,
  type SeedOptions,
  type SeedRates,
} from "./seed";

export {
  LEDGER_STORAGE_KEY,
  createLedgerStore,
  demoNow,
  isPersistedLedgerHealthy,
  selectBalances,
  selectClockSchedule,
  selectTreasuryValue,
  useLedgerStore,
  type ClockAdvanceReport,
  type ClockEvent,
  type CreateLedgerStoreOptions,
  type LedgerActions,
  type LedgerData,
  type LedgerStore,
  type TransferActionOptions,
} from "./store";

export type {
  Account,
  AccountId,
  AccountKind,
  AuditEvent,
  AuditEventInput,
  AuditKind,
  ExternalAccountId,
  InternalAccountId,
  JournalEntry,
  JournalLine,
  LineDirection,
  TBillPosition,
  Transfer,
  TransferAction,
  TransferBillIntent,
  TransferError,
  TransferOutcome,
  TransferResult,
  TransferStatus,
} from "./types";
