/**
 * Integration tests for the bank-connection service, against a REAL
 * Postgres — same harness as `lib/ledger/postgres.test.ts`: they run only
 * when `TEST_DATABASE_URL` is set (a Neon branch per PR in CI, any scratch
 * database locally), apply migrations idempotently, and never truncate —
 * each test provisions its own organization.
 *
 * The load-bearing assertions are about the token's lifecycle: the service
 * only ever sees ciphertext, and revocation — from any path — wipes it.
 */

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createDb, type Db } from "@/lib/db/client";
import { plaidItems } from "@/lib/db/schema";
import { createPostgresLedgerBackend, provisionOrganization } from "@/lib/ledger/postgres";
import {
  applyBalanceSync,
  applyTransactionsSync,
  findItemByPlaidId,
  listBankItems,
  listBankTransactions,
  listSyncableItems,
  markBankItemRepaired,
  markBankItemStatus,
  recordBankItem,
  type BankActor,
} from "./service";

const url = process.env.TEST_DATABASE_URL;

let counter = 0;
const ACTOR: BankActor = { label: "cfo@example.com", source: "203.0.113.9 · Chrome on macOS" };

describe.skipIf(url === undefined)("bank service", () => {
  let db: Db;
  let pool: Pool;

  beforeAll(async () => {
    ({ db, pool } = createDb({ connectionString: url! }));
    await migrate(db, { migrationsFolder: "drizzle" });
  });

  afterAll(async () => {
    await pool.end();
  });

  async function freshOrg(): Promise<string> {
    const n = ++counter;
    return provisionOrganization(db, {
      name: `Bank Test Co ${n} ${process.pid}`,
      ownerUserId: `user_bank_${n}_${process.pid}`,
    });
  }

  async function connect(orgId: string): Promise<{ itemId: string; plaidItemId: string }> {
    const plaidItemId = `item-${++counter}-${process.pid}`;
    const itemId = await recordBankItem(db, {
      orgId,
      plaidItemId,
      institutionId: "ins_109508",
      institutionName: "First Platypus Bank",
      accessTokenCiphertext: "v1:aXY=:dGFn:Y2lwaGVydGV4dA==",
      connectedBy: "user_connector",
      actor: ACTOR,
      accounts: [
        { id: `acc-a-${counter}`, name: "Plaid Checking", mask: "0000", type: "depository", subtype: "checking" },
        { id: `acc-b-${counter}`, name: "Plaid CD", mask: "2222", type: "depository", subtype: "cd" },
      ],
    });
    return { itemId, plaidItemId };
  }

  it("records an item with its accounts and audits the connection", async () => {
    const orgId = await freshOrg();
    const { itemId } = await connect(orgId);

    const items = await listBankItems(db, orgId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: itemId,
      institutionName: "First Platypus Bank",
      status: "active",
    });
    expect(items[0].accounts).toHaveLength(2);
    expect(items[0].accounts.map((a) => a.currentCents)).toEqual([null, null]);

    const { auditLog } = await createPostgresLedgerBackend(db, {
      orgId,
      actor: "test",
    }).getSnapshot();
    const bankEvents = auditLog.filter((event) => event.kind === "bank");
    expect(bankEvents).toHaveLength(1);
    expect(bankEvents[0]).toMatchObject({
      actor: ACTOR.label,
      source: ACTOR.source,
      refId: `bank:${itemId}`,
    });
    expect(bankEvents[0].description).toContain("First Platypus Bank");
    expect(bankEvents[0].description).toContain("read-only");
    // The audit trail must never carry token material.
    expect(bankEvents[0].description).not.toContain("v1:");
  });

  it("lands balance and transaction syncs, cursor included", async () => {
    const orgId = await freshOrg();
    const { itemId } = await connect(orgId);
    const [checking] = (await listBankItems(db, orgId))[0].accounts;

    await applyBalanceSync(db, orgId, itemId, [
      { accountId: checking.id, availableCents: 90_00n, currentCents: 100_00n },
    ]);
    await applyTransactionsSync(db, orgId, itemId, {
      added: [
        { id: `t1-${itemId}`, accountId: checking.id, date: "2026-07-15", name: "Vendor", amountCents: 25_00n, pending: false },
        { id: `t2-${itemId}`, accountId: checking.id, date: "2026-07-16", name: "Pending card", amountCents: 5_00n, pending: true },
        // An account Plaid knows but we never recorded is skipped, not an error.
        { id: `t3-${itemId}`, accountId: "acc-unknown", date: "2026-07-16", name: "Ghost", amountCents: 1_00n, pending: false },
      ],
      modified: [],
      removed: [],
      nextCursor: "cursor-1",
    });

    const [item] = await listBankItems(db, orgId);
    const synced = item.accounts.find((a) => a.id === checking.id);
    expect(synced?.currentCents).toBe(100_00n);
    expect(synced?.availableCents).toBe(90_00n);
    expect(synced?.balanceAsOf).not.toBeNull();

    let txns = await listBankTransactions(db, orgId, "2026-01-01");
    expect(txns.map((t) => t.id).sort()).toEqual([`t1-${itemId}`, `t2-${itemId}`].sort());

    // A later page modifies one (pending → posted) and removes the other.
    await applyTransactionsSync(db, orgId, itemId, {
      added: [],
      modified: [
        { id: `t2-${itemId}`, accountId: checking.id, date: "2026-07-16", name: "Posted card", amountCents: 5_00n, pending: false },
      ],
      removed: [`t1-${itemId}`],
      nextCursor: "cursor-2",
    });
    txns = await listBankTransactions(db, orgId, "2026-01-01");
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({ id: `t2-${itemId}`, name: "Posted card", pending: false });

    const syncable = await listSyncableItems(db, orgId);
    expect(syncable).toEqual([
      expect.objectContaining({ itemId, transactionsCursor: "cursor-2" }),
    ]);
  });

  it("revocation wipes the ciphertext, clears snapshots, and audits — idempotently", async () => {
    const orgId = await freshOrg();
    const { itemId, plaidItemId } = await connect(orgId);
    const [checking] = (await listBankItems(db, orgId))[0].accounts;
    await applyBalanceSync(db, orgId, itemId, [
      { accountId: checking.id, availableCents: 1n, currentCents: 1n },
    ]);

    await markBankItemStatus(db, {
      orgId,
      itemId,
      status: "revoked",
      actor: { label: "Plaid" },
      description: "Access to First Platypus Bank was revoked",
    });

    const [row] = await db
      .select()
      .from(plaidItems)
      .where(and(eq(plaidItems.orgId, orgId), eq(plaidItems.id, itemId)));
    expect(row.status).toBe("revoked");
    expect(row.accessTokenCiphertext).toBe("");
    expect(row.revokedAt).not.toBeNull();

    const [item] = await listBankItems(db, orgId);
    expect(item.accounts.every((a) => a.currentCents === null)).toBe(true);
    expect(await listSyncableItems(db, orgId)).toEqual([]);
    expect(await findItemByPlaidId(db, plaidItemId)).toMatchObject({
      status: "revoked",
      accessTokenCiphertext: "",
    });

    // Replay converges: same status again writes no second audit event.
    await markBankItemStatus(db, {
      orgId,
      itemId,
      status: "revoked",
      actor: { label: "Plaid" },
      description: "Access to First Platypus Bank was revoked",
    });
    const { auditLog } = await createPostgresLedgerBackend(db, {
      orgId,
      actor: "test",
    }).getSnapshot();
    expect(auditLog.filter((e) => e.kind === "bank")).toHaveLength(2); // connect + revoke
  });

  it("login_required keeps the ciphertext and heals through repair", async () => {
    const orgId = await freshOrg();
    const { itemId } = await connect(orgId);

    await markBankItemStatus(db, {
      orgId,
      itemId,
      status: "login_required",
      actor: { label: "Plaid" },
      description: "First Platypus Bank needs to be reconnected",
    });
    let [item] = await listBankItems(db, orgId);
    expect(item.status).toBe("login_required");
    expect(await listSyncableItems(db, orgId)).toEqual([]);

    await markBankItemRepaired(db, {
      orgId,
      itemId,
      actor: ACTOR,
      institutionName: "First Platypus Bank",
    });
    [item] = await listBankItems(db, orgId);
    expect(item.status).toBe("active");
    expect(await listSyncableItems(db, orgId)).toHaveLength(1);

    // Repair never resurrects a revoked item.
    await markBankItemStatus(db, {
      orgId,
      itemId,
      status: "revoked",
      actor: { label: "Plaid" },
      description: "Access revoked",
    });
    await markBankItemRepaired(db, {
      orgId,
      itemId,
      actor: ACTOR,
      institutionName: "First Platypus Bank",
    });
    [item] = await listBankItems(db, orgId);
    expect(item.status).toBe("revoked");
  });

  it("scopes every read to the organization", async () => {
    const orgA = await freshOrg();
    const orgB = await freshOrg();
    await connect(orgA);

    expect(await listBankItems(db, orgB)).toEqual([]);
    expect(await listBankTransactions(db, orgB, "2026-01-01")).toEqual([]);
    expect(await listSyncableItems(db, orgB)).toEqual([]);
  });
});
