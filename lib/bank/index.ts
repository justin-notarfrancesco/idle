/**
 * Client-safe entry for the bank-data layer: the pure analytics that turn
 * Plaid shapes into the opportunity-cost engine's inputs, and the pure
 * lifecycle rules. Server code (the Plaid client, the database service, the
 * webhook verifier) lives behind `./server`, `./service`, and `./plaid` —
 * all `server-only`.
 */

export {
  BANK_ASSUMPTION_NOTES,
  BANK_IDLE_LABEL,
  centsFromPlaidAmount,
  dailyIdleCashSeries,
  idleCashInsights,
  isIdleCashAccount,
  monthlyBankBurnCents,
  type AccountSnapshot,
  type BankTransaction,
  type ConnectedAccountLike,
  type ConnectedItemLike,
  type IdleCashInsights,
  type IdleCashYieldLost,
} from "./analytics";

export {
  actionForPlaidError,
  bankWebhookAction,
  type BankItemAction,
} from "./webhook";
