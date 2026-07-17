/**
 * Bank-connection service: record connected Plaid items, land balance and
 * transaction syncs, and honor revocation. Database only — no Plaid client
 * here, so the whole module integration-tests against a scratch Postgres
 * (the same rule as `lib/orgs/service.ts`). The Plaid calls live in
 * `lib/bank/server.ts`, which orchestrates client ↔ service.
 *
 * Design rules, shared with the rest of the query layer:
 *
 * - **Environment-free.** Every function takes a `Db` handle.
 * - **Tenancy is structural.** Every statement is scoped by `org_id`; the
 *   webhook path resolves an org from Plaid's item id first and then talks
 *   to that org's rows only.
 * - **Serialized per org.** Mutations lock the organization row, keeping
 *   audit sequences dense.
 * - **Tokens are ciphertext at this boundary.** The service stores and
 *   returns `accessTokenCiphertext` opaquely; encryption and decryption
 *   happen in the caller, and nothing here ever sees — or can log — a
 *   plaintext token.
 * - **Connection lifecycle is audited.** Connect, disconnect, and revocation
 *   append `bank` audit events to the same append-only log as the books.
 */

import { and, asc, eq, gte, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { plaidAccounts, plaidItems, plaidTransactions } from "@/lib/db/schema";
import { appendAuditEvents, lockOrganizationRow } from "@/lib/ledger/postgres";

// ---------------------------------------------------------------------------
// Shapes

export type BankItemStatus = "active" | "login_required" | "revoked";

export interface BankAccount {
  readonly id: string;
  readonly itemId: string;
  readonly name: string;
  readonly mask: string | null;
  readonly type: string;
  readonly subtype: string | null;
  readonly availableCents: bigint | null;
  readonly currentCents: bigint | null;
  /** ISO instant of the last balance observation, or null before one. */
  readonly balanceAsOf: string | null;
}

export interface BankItem {
  readonly id: string;
  readonly plaidItemId: string;
  readonly institutionName: string;
  readonly status: BankItemStatus;
  readonly connectedBy: string;
  readonly createdAt: string;
  readonly accounts: readonly BankAccount[];
}

export interface BankTransactionRow {
  readonly id: string;
  readonly accountId: string;
  readonly date: string;
  readonly name: string;
  readonly amountCents: bigint;
  readonly pending: boolean;
}

/** Who performed a bank action, for the audit log. */
export interface BankActor {
  readonly label: string;
  readonly source?: string;
}

function bankAudit(
  actor: BankActor,
  description: string,
  now: Date,
  refId: string,
) {
  return {
    timestamp: now.toISOString(),
    actor: actor.label,
    kind: "bank" as const,
    description,
    refId,
    ...(actor.source !== undefined && { source: actor.source }),
  };
}

// ---------------------------------------------------------------------------
// Reads

export async function listBankItems(db: Db, orgId: string): Promise<BankItem[]> {
  const items = await db
    .select()
    .from(plaidItems)
    .where(eq(plaidItems.orgId, orgId))
    .orderBy(asc(plaidItems.createdAt), asc(plaidItems.id));
  if (items.length === 0) return [];
  const accounts = await db
    .select()
    .from(plaidAccounts)
    .where(
      and(
        eq(plaidAccounts.orgId, orgId),
        inArray(plaidAccounts.itemId, items.map((item) => item.id)),
      ),
    )
    .orderBy(asc(plaidAccounts.name), asc(plaidAccounts.id));
  return items.map((item) => ({
    id: item.id,
    plaidItemId: item.plaidItemId,
    institutionName: item.institutionName,
    status: item.status as BankItemStatus,
    connectedBy: item.connectedBy,
    createdAt: item.createdAt.toISOString(),
    accounts: accounts
      .filter((account) => account.itemId === item.id)
      .map((account) => ({
        id: account.id,
        itemId: account.itemId,
        name: account.name,
        mask: account.mask,
        type: account.type,
        subtype: account.subtype,
        availableCents: account.availableCents,
        currentCents: account.currentCents,
        balanceAsOf: account.balanceAsOf?.toISOString() ?? null,
      })),
  }));
}

/** Posted + pending transactions on or after `fromDate`, org-scoped. */
export async function listBankTransactions(
  db: Db,
  orgId: string,
  fromDate: string,
): Promise<BankTransactionRow[]> {
  const rows = await db
    .select()
    .from(plaidTransactions)
    .where(
      and(eq(plaidTransactions.orgId, orgId), gte(plaidTransactions.date, fromDate)),
    )
    .orderBy(asc(plaidTransactions.date), asc(plaidTransactions.id));
  return rows.map((row) => ({
    id: row.id,
    accountId: row.accountId,
    date: row.date,
    name: row.name,
    amountCents: row.amountCents,
    pending: row.pending,
  }));
}

/**
 * Resolve a webhook's item id to the row that must handle it — including
 * the org, which the webhook itself never carries. Returns the ciphertext
 * so the caller can decrypt and sync.
 */
export async function findItemByPlaidId(
  db: Db,
  plaidItemId: string,
): Promise<{
  orgId: string;
  itemId: string;
  status: BankItemStatus;
  accessTokenCiphertext: string;
  transactionsCursor: string | null;
} | null> {
  const [row] = await db
    .select()
    .from(plaidItems)
    .where(eq(plaidItems.plaidItemId, plaidItemId));
  if (row === undefined) return null;
  return {
    orgId: row.orgId,
    itemId: row.id,
    status: row.status as BankItemStatus,
    accessTokenCiphertext: row.accessTokenCiphertext,
    transactionsCursor: row.transactionsCursor,
  };
}

/** Every item an org-wide refresh must sync (active or recoverable). */
export async function listSyncableItems(
  db: Db,
  orgId: string,
): Promise<
  { itemId: string; plaidItemId: string; accessTokenCiphertext: string; transactionsCursor: string | null }[]
> {
  const rows = await db
    .select()
    .from(plaidItems)
    .where(and(eq(plaidItems.orgId, orgId), eq(plaidItems.status, "active")));
  return rows.map((row) => ({
    itemId: row.id,
    plaidItemId: row.plaidItemId,
    accessTokenCiphertext: row.accessTokenCiphertext,
    transactionsCursor: row.transactionsCursor,
  }));
}

// ---------------------------------------------------------------------------
// Mutations

export interface RecordBankItemInput {
  readonly orgId: string;
  readonly plaidItemId: string;
  readonly institutionId: string | null;
  readonly institutionName: string;
  /** Already encrypted by the caller (`lib/bank/crypto.ts`). */
  readonly accessTokenCiphertext: string;
  readonly connectedBy: string;
  readonly actor: BankActor;
  readonly accounts: readonly {
    readonly id: string;
    readonly name: string;
    readonly mask: string | null;
    readonly type: string;
    readonly subtype: string | null;
  }[];
  readonly now?: Date;
}

/**
 * Record a newly connected item and its accounts, and audit the connection.
 * Returns the new item's id.
 */
export async function recordBankItem(
  db: Db,
  input: RecordBankItemInput,
): Promise<string> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const [item] = await tx
      .insert(plaidItems)
      .values({
        orgId: input.orgId,
        plaidItemId: input.plaidItemId,
        institutionId: input.institutionId,
        institutionName: input.institutionName,
        accessTokenCiphertext: input.accessTokenCiphertext,
        connectedBy: input.connectedBy,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: plaidItems.id });
    if (input.accounts.length > 0) {
      await tx.insert(plaidAccounts).values(
        input.accounts.map((account) => ({
          orgId: input.orgId,
          itemId: item.id,
          id: account.id,
          name: account.name,
          mask: account.mask,
          type: account.type,
          subtype: account.subtype,
        })),
      );
    }
    await appendAuditEvents(tx, input.orgId, [
      bankAudit(
        input.actor,
        `Connected ${input.institutionName} (${input.accounts.length} account${
          input.accounts.length === 1 ? "" : "s"
        }, read-only)`,
        now,
        `bank:${item.id}`,
      ),
    ]);
    return item.id;
  });
}

export interface BalanceObservation {
  readonly accountId: string;
  readonly availableCents: bigint | null;
  readonly currentCents: bigint | null;
}

/** Land a balance sync: overwrite each account's snapshot, stamped `now`. */
export async function applyBalanceSync(
  db: Db,
  orgId: string,
  itemId: string,
  balances: readonly BalanceObservation[],
  now: Date = new Date(),
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const balance of balances) {
      await tx
        .update(plaidAccounts)
        .set({
          availableCents: balance.availableCents,
          currentCents: balance.currentCents,
          balanceAsOf: now,
        })
        .where(
          and(
            eq(plaidAccounts.orgId, orgId),
            eq(plaidAccounts.itemId, itemId),
            eq(plaidAccounts.id, balance.accountId),
          ),
        );
    }
    await tx
      .update(plaidItems)
      .set({ updatedAt: now })
      .where(and(eq(plaidItems.orgId, orgId), eq(plaidItems.id, itemId)));
  });
}

export interface TransactionUpsert {
  readonly id: string;
  readonly accountId: string;
  readonly date: string;
  readonly name: string;
  readonly amountCents: bigint;
  readonly pending: boolean;
}

export interface TransactionsSyncPage {
  readonly added: readonly TransactionUpsert[];
  readonly modified: readonly TransactionUpsert[];
  readonly removed: readonly string[];
  readonly nextCursor: string;
}

/**
 * Land one `/transactions/sync` page. This cache is mutable by design:
 * removed transactions are deleted, modified ones overwritten — Plaid is
 * authoritative for this data, the append-only rule protects the books.
 * Upserts skip rows whose account isn't recorded (Plaid can surface
 * accounts filtered out at connect time).
 */
export async function applyTransactionsSync(
  db: Db,
  orgId: string,
  itemId: string,
  page: TransactionsSyncPage,
  now: Date = new Date(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const known = await tx
      .select({ id: plaidAccounts.id })
      .from(plaidAccounts)
      .where(and(eq(plaidAccounts.orgId, orgId), eq(plaidAccounts.itemId, itemId)));
    const knownIds = new Set(known.map((row) => row.id));
    const upserts = [...page.added, ...page.modified].filter((t) =>
      knownIds.has(t.accountId),
    );
    for (const t of upserts) {
      await tx
        .insert(plaidTransactions)
        .values({
          orgId,
          accountId: t.accountId,
          id: t.id,
          date: t.date,
          name: t.name,
          amountCents: t.amountCents,
          pending: t.pending,
        })
        .onConflictDoUpdate({
          target: [plaidTransactions.orgId, plaidTransactions.id],
          set: {
            date: t.date,
            name: t.name,
            amountCents: t.amountCents,
            pending: t.pending,
          },
        });
    }
    if (page.removed.length > 0) {
      await tx
        .delete(plaidTransactions)
        .where(
          and(
            eq(plaidTransactions.orgId, orgId),
            inArray(plaidTransactions.id, [...page.removed]),
          ),
        );
    }
    await tx
      .update(plaidItems)
      .set({ transactionsCursor: page.nextCursor, updatedAt: now })
      .where(and(eq(plaidItems.orgId, orgId), eq(plaidItems.id, itemId)));
  });
}

export interface MarkItemStatusInput {
  readonly orgId: string;
  readonly itemId: string;
  readonly status: Exclude<BankItemStatus, "active">;
  readonly actor: BankActor;
  /** Audit description, e.g. `Disconnected Chase`. Written once per change. */
  readonly description: string;
  readonly now?: Date;
}

/**
 * Move an item to `login_required` or `revoked`. Revocation is the token's
 * end of life: the ciphertext is wiped in the same transaction (the DDL
 * check enforces the pairing), and the balance snapshots are cleared so a
 * dead connection can't keep feeding stale numbers into the analytics.
 * Idempotent — re-marking the same status writes nothing.
 */
export async function markBankItemStatus(
  db: Db,
  input: MarkItemStatusInput,
): Promise<void> {
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const [item] = await tx
      .select({ status: plaidItems.status })
      .from(plaidItems)
      .where(and(eq(plaidItems.orgId, input.orgId), eq(plaidItems.id, input.itemId)))
      .for("update");
    if (item === undefined || item.status === input.status) return;
    await tx
      .update(plaidItems)
      .set({
        status: input.status,
        updatedAt: now,
        ...(input.status === "revoked" && {
          accessTokenCiphertext: "",
          revokedAt: now,
        }),
      })
      .where(and(eq(plaidItems.orgId, input.orgId), eq(plaidItems.id, input.itemId)));
    if (input.status === "revoked") {
      await tx
        .update(plaidAccounts)
        .set({ availableCents: null, currentCents: null, balanceAsOf: null })
        .where(
          and(
            eq(plaidAccounts.orgId, input.orgId),
            eq(plaidAccounts.itemId, input.itemId),
          ),
        );
    }
    await appendAuditEvents(tx, input.orgId, [
      bankAudit(input.actor, input.description, now, `bank:${input.itemId}`),
    ]);
  });
}

/**
 * Reactivate a `login_required` item after the user repairs it through Link
 * update mode. Update mode heals the existing access token, so the stored
 * ciphertext stays; a `revoked` item can never be repaired this way — its
 * token is gone and the institution must be connected fresh.
 */
export async function markBankItemRepaired(
  db: Db,
  input: {
    readonly orgId: string;
    readonly itemId: string;
    readonly actor: BankActor;
    readonly institutionName: string;
    readonly now?: Date;
  },
): Promise<void> {
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const [item] = await tx
      .select({ status: plaidItems.status })
      .from(plaidItems)
      .where(and(eq(plaidItems.orgId, input.orgId), eq(plaidItems.id, input.itemId)))
      .for("update");
    if (item === undefined || item.status !== "login_required") return;
    await tx
      .update(plaidItems)
      .set({ status: "active", updatedAt: now })
      .where(and(eq(plaidItems.orgId, input.orgId), eq(plaidItems.id, input.itemId)));
    await appendAuditEvents(tx, input.orgId, [
      bankAudit(
        input.actor,
        `Reconnected ${input.institutionName}`,
        now,
        `bank:${input.itemId}`,
      ),
    ]);
  });
}
