/**
 * Pure decision logic for Plaid webhooks and Plaid API errors — what a given
 * signal means for a connected item's lifecycle. Pure so revocation handling
 * (the part that must not be wrong) is unit-testable without Plaid, the
 * database, or a request.
 */

/** What the connection lifecycle should do about a signal. */
export type BankItemAction =
  /** Pull fresh transactions/balances. */
  | "sync"
  /** The bank wants the user back through Link update mode. */
  | "login_required"
  /** Link update mode fixed it without us — mark active again. */
  | "repaired"
  /** Access is gone for good: wipe the token, stop syncing. */
  | "revoked"
  | "ignore";

/**
 * Interpret a Plaid webhook. `code` is `webhook_code`; `errorCode` is
 * `error.error_code` on `ITEM: ERROR` payloads.
 */
export function bankWebhookAction(
  type: string,
  code: string,
  errorCode?: string | null,
): BankItemAction {
  if (type === "TRANSACTIONS") {
    switch (code) {
      case "SYNC_UPDATES_AVAILABLE":
      // Legacy transaction webhooks, still sent to some items.
      case "INITIAL_UPDATE":
      case "HISTORICAL_UPDATE":
      case "DEFAULT_UPDATE":
        return "sync";
      default:
        return "ignore";
    }
  }
  if (type === "ITEM") {
    switch (code) {
      case "ERROR":
        return errorCode === "ITEM_LOGIN_REQUIRED" ? "login_required" : "ignore";
      case "PENDING_EXPIRATION":
      case "PENDING_DISCONNECT":
        return "login_required";
      case "LOGIN_REPAIRED":
        return "repaired";
      // The user revoked access at the bank or via the Plaid portal. This is
      // the token-revocation path: honor it by wiping the stored ciphertext.
      case "USER_PERMISSION_REVOKED":
      case "USER_ACCOUNT_REVOKED":
        return "revoked";
      default:
        return "ignore";
    }
  }
  return "ignore";
}

/**
 * What a Plaid *API error* on a normal call means for the item, or null for
 * errors that say nothing about the connection (rate limits, outages, bugs).
 */
export function actionForPlaidError(errorCode: string | null): BankItemAction | null {
  switch (errorCode) {
    case "ITEM_LOGIN_REQUIRED":
      return "login_required";
    // The item no longer exists at Plaid, or the user withdrew consent —
    // either way the token is dead and must be treated as revoked.
    case "ITEM_NOT_FOUND":
    case "USER_PERMISSION_REVOKED":
    case "ACCESS_NOT_GRANTED":
      return "revoked";
    default:
      return null;
  }
}

/**
 * Extract Plaid's `error_code` from a thrown request error without touching
 * anything else on the object. The error itself must never be logged or
 * rethrown as-is: Plaid request errors carry the full request config —
 * headers with `PLAID-SECRET`, bodies with the plaintext access token.
 */
export function plaidErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { response?: { data?: { error_code?: unknown } } }).response
    ?.data;
  return typeof data?.error_code === "string" ? data.error_code : null;
}

/** A Plaid failure, reduced to the one field that is safe to surface. */
export class PlaidRequestError extends Error {
  readonly code: string | null;
  constructor(code: string | null) {
    super(`Plaid request failed${code === null ? "" : ` (${code})`}`);
    this.name = "PlaidRequestError";
    this.code = code;
  }
}
