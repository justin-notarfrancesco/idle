/**
 * Public entry point for the ledger. Client-safe: nothing in this module (or
 * its imports) touches server-only code — rate types come from
 * `lib/rates/types`, never the server-only `lib/rates` index.
 *
 * One interface, two implementations ({@link LedgerBackend}):
 * - the seeded in-memory demo store (exported here, powers the Meridian
 *   Robotics sandbox), and
 * - the persistent tenant-scoped Postgres ledger, reached through the
 *   server-only twin `lib/ledger/server.ts` — it binds `DATABASE_URL`, so it
 *   cannot be re-exported from this client-safe index.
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
  createDemoLedgerBackend,
  type DemoLedgerSource,
  type LedgerBackend,
  type LedgerSnapshot,
} from "./backend";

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
  generateCatchUpData,
  type CatchUpData,
  type CatchUpInput,
} from "./catchup";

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
  type DemoAdvanceReport,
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
