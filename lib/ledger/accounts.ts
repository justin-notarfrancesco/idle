/**
 * Meridian Robotics' chart of accounts, and balance derivation.
 *
 * Balances are never stored: an account's balance is always the fold of every
 * journal line that touches it. That makes "the ledger balances" a structural
 * property (journal.ts refuses unbalanced entries) instead of something state
 * updates must remember to maintain.
 */

import type {
  Account,
  AccountId,
  InternalAccountId,
  JournalEntry,
} from "./types";

export const ACCOUNTS: Record<AccountId, Account> = {
  operating: {
    id: "operating",
    kind: "checking",
    displayName: "Operating Checking",
    internal: true,
    normalBalance: "debit",
  },
  payroll: {
    id: "payroll",
    kind: "checking",
    displayName: "Payroll",
    internal: true,
    normalBalance: "debit",
  },
  treasury: {
    id: "treasury",
    kind: "treasury",
    displayName: "Treasury (T-bills)",
    internal: true,
    normalBalance: "debit",
  },
  mmf: {
    id: "mmf",
    kind: "money_market",
    displayName: "Money Market",
    internal: true,
    normalBalance: "debit",
  },
  "ext:revenue": {
    id: "ext:revenue",
    kind: "external",
    displayName: "Revenue (external)",
    internal: false,
    normalBalance: "credit",
  },
  "ext:payroll": {
    id: "ext:payroll",
    kind: "external",
    displayName: "Payroll expense (external)",
    internal: false,
    normalBalance: "debit",
  },
  "ext:vendors": {
    id: "ext:vendors",
    kind: "external",
    displayName: "Vendor expense (external)",
    internal: false,
    normalBalance: "debit",
  },
  "ext:equity": {
    id: "ext:equity",
    kind: "external",
    displayName: "Equity financing (external)",
    internal: false,
    normalBalance: "credit",
  },
  "ext:interest": {
    id: "ext:interest",
    kind: "external",
    displayName: "Interest income (external)",
    internal: false,
    normalBalance: "credit",
  },
};

export const ACCOUNT_IDS = Object.keys(ACCOUNTS) as readonly AccountId[];

export const INTERNAL_ACCOUNT_IDS: readonly InternalAccountId[] = [
  "operating",
  "payroll",
  "treasury",
  "mmf",
];

export function isAccountId(id: string): id is AccountId {
  return Object.hasOwn(ACCOUNTS, id);
}

export function isInternalAccountId(id: string): id is InternalAccountId {
  return isAccountId(id) && ACCOUNTS[id].internal;
}

/**
 * Fold every journal line into per-account balances, in integer cents.
 *
 * A line in the account's normal direction increases its balance; the
 * opposite direction decreases it. All accounts start at zero — Meridian's
 * opening cash arrives as an equity journal entry, not as a magic number.
 */
export function deriveBalances(
  entries: readonly JournalEntry[],
): Record<AccountId, bigint> {
  const balances = Object.fromEntries(
    ACCOUNT_IDS.map((id) => [id, 0n]),
  ) as Record<AccountId, bigint>;
  for (const entry of entries) {
    for (const line of entry.lines) {
      const delta =
        line.direction === ACCOUNTS[line.accountId].normalBalance
          ? line.amountCents
          : -line.amountCents;
      balances[line.accountId] += delta;
    }
  }
  return balances;
}
