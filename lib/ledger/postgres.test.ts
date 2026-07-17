/**
 * Integration tests for the Postgres ledger backend, against a REAL Postgres.
 *
 * They run only when `TEST_DATABASE_URL` is set — deliberately not
 * `DATABASE_URL`, so pointing them at the app's database takes an explicit
 * act. In CI this is a Neon branch created per PR (`.github/workflows/ci.yml`);
 * locally, any scratch Postgres works:
 *
 *     TEST_DATABASE_URL=postgres://localhost:5432/idle_test pnpm test:db
 *
 * Migrations are applied idempotently in `beforeAll`. Tests never truncate:
 * each suite provisions fresh organizations and asserts only inside them —
 * which is itself a standing demonstration of tenant isolation (and the
 * append-only triggers would refuse a cleanup anyway).
 */

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createDb, type Db } from "@/lib/db/client";
import { easternInstant } from "./calendar";
import { entriesBalance } from "./journal";
import {
  createPostgresLedgerBackend,
  provisionOrganization,
  type PostgresLedgerBackend,
} from "./postgres";
import { ACCOUNT_IDS } from "./accounts";

const url = process.env.TEST_DATABASE_URL;

// Fixed, DST-stable business days well inside lib/money's 2025–2027 Fed
// calendar. Wednesday July 15, 2026 and the days after are plain business days.
const DAY1 = "2026-07-15";
const DAY2 = "2026-07-16";
const DAY3 = "2026-07-17";

const OWNER = "user_owner_1";
const CONTROLLER = "maya@example.com";
const CFO = "priya@example.com";

function dollars(n: number): bigint {
  return BigInt(n) * 100n;
}

describe.skipIf(url === undefined)("postgres ledger backend", () => {
  let db: Db;
  let pool: Pool;

  beforeAll(async () => {
    ({ db, pool } = createDb({ connectionString: url! }));
    await migrate(db, { migrationsFolder: "drizzle" });
  });

  afterAll(async () => {
    await pool.end();
  });

  /** A fresh org funded with `openingCents` in Operating via an equity wire. */
  async function fundedOrg(
    openingCents: bigint,
  ): Promise<{ orgId: string; ledger: PostgresLedgerBackend }> {
    const orgId = await provisionOrganization(db, {
      name: "Test Co",
      ownerUserId: OWNER,
    });
    const ledger = createPostgresLedgerBackend(db, { orgId, actor: CONTROLLER });
    await ledger.postJournalEntry({
      id: "je:opening",
      date: DAY1,
      postedAt: easternInstant(DAY1, "09:00").toISOString(),
      description: "Opening equity wire",
      lines: [
        { accountId: "operating", direction: "debit", amountCents: openingCents },
        { accountId: "ext:equity", direction: "credit", amountCents: openingCents },
      ],
    });
    return { orgId, ledger };
  }

  it("provisions an org with the full chart of accounts at zero", async () => {
    const orgId = await provisionOrganization(db, {
      name: "Fresh Co",
      ownerUserId: OWNER,
    });
    const ledger = createPostgresLedgerBackend(db, { orgId, actor: OWNER });
    const balances = await ledger.getBalances();
    expect(Object.keys(balances).sort()).toEqual([...ACCOUNT_IDS].sort());
    for (const id of ACCOUNT_IDS) {
      expect(balances[id]).toBe(0n);
    }
  });

  it("round-trips a funding entry with bigint cents intact", async () => {
    const { ledger } = await fundedOrg(dollars(8_000_000));
    const balances = await ledger.getBalances();
    expect(balances.operating).toBe(dollars(8_000_000));
    expect(balances["ext:equity"]).toBe(dollars(8_000_000));

    const snapshot = await ledger.getSnapshot();
    expect(snapshot.entries).toHaveLength(1);
    const [entry] = snapshot.entries;
    expect(entry.postedAt).toBe(easternInstant(DAY1, "09:00").toISOString());
    expect(typeof entry.lines[0].amountCents).toBe("bigint");
    expect(entriesBalance(snapshot.entries)).toBe(true);
    expect(snapshot.auditLog).toHaveLength(1);
    expect(snapshot.auditLog[0].kind).toBe("journal_entry");
  });

  it("rejects an unbalanced entry without touching the database", async () => {
    const { ledger } = await fundedOrg(dollars(1_000));
    await expect(
      ledger.postJournalEntry({
        id: "je:unbalanced",
        date: DAY1,
        postedAt: easternInstant(DAY1, "09:30").toISOString(),
        description: "Does not balance",
        lines: [
          { accountId: "operating", direction: "debit", amountCents: 100n },
          { accountId: "ext:equity", direction: "credit", amountCents: 99n },
        ],
      }),
    ).rejects.toThrow(/does not balance/);
    const snapshot = await ledger.getSnapshot();
    expect(snapshot.entries).toHaveLength(1); // only the funding entry
  });

  it("walks a sweep draft → settled, posting exactly one balanced entry", async () => {
    const { ledger } = await fundedOrg(dollars(5_000_000));

    const draft = await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: dollars(1_500_000),
        memo: "Idle cash sweep to money market",
      },
      { now: easternInstant(DAY1, "10:02") },
    );
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(draft.value.transfer.id).toBe("tr:1");

    const submitted = await ledger.advanceTransfer("tr:1", "submit", {
      now: easternInstant(DAY1, "10:03"),
      actor: CONTROLLER,
    });
    expect(submitted.ok).toBe(true);

    // $1.5M is above the dual-approval threshold — a different actor approves.
    const approved = await ledger.advanceTransfer("tr:1", "approve", {
      now: easternInstant(DAY1, "11:20"),
      actor: CFO,
    });
    expect(approved.ok).toBe(true);

    // Initiated at 11:45 ET, before the 2 PM cutoff: settles same day.
    const initiated = await ledger.advanceTransfer("tr:1", "initiate", {
      now: easternInstant(DAY1, "11:45"),
    });
    expect(initiated.ok).toBe(true);
    if (!initiated.ok) return;
    expect(initiated.value.transfer.expectedSettlementDate).toBe(DAY1);
    expect(initiated.value.transfer.initiatedAt).toBe(
      easternInstant(DAY1, "11:45").toISOString(),
    );

    const settled = await ledger.advanceTransfer("tr:1", "settle", {
      now: easternInstant(DAY1, "16:30"),
      actor: "system",
    });
    expect(settled.ok).toBe(true);

    const balances = await ledger.getBalances();
    expect(balances.operating).toBe(dollars(3_500_000));
    expect(balances.mmf).toBe(dollars(1_500_000));

    const snapshot = await ledger.getSnapshot();
    expect(snapshot.transfers["tr:1"].status).toBe("settled");
    expect(snapshot.entries).toHaveLength(2); // funding + settlement
    expect(entriesBalance(snapshot.entries)).toBe(true);
    // Audit trail: funding entry + 5 transitions + settlement journal entry.
    expect(snapshot.auditLog.map((e) => e.seq)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("stamps next-business-day settlement at initiation after the 2 PM ET cutoff", async () => {
    const { ledger } = await fundedOrg(dollars(1_000_000));
    await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: dollars(50_000),
        memo: "After-cutoff sweep",
      },
      { now: easternInstant(DAY1, "14:30") },
    );
    await ledger.advanceTransfer("tr:1", "submit", { now: easternInstant(DAY1, "14:31") });
    await ledger.advanceTransfer("tr:1", "approve", { now: easternInstant(DAY1, "14:40") });
    const initiated = await ledger.advanceTransfer("tr:1", "initiate", {
      now: easternInstant(DAY1, "15:07"),
    });
    expect(initiated.ok).toBe(true);
    if (!initiated.ok) return;
    expect(initiated.value.transfer.expectedSettlementDate).toBe(DAY2);

    // Settling the same day is a typed error, and nothing is persisted.
    const early = await ledger.advanceTransfer("tr:1", "settle", {
      now: easternInstant(DAY1, "17:00"),
    });
    expect(early.ok).toBe(false);
    if (early.ok) return;
    expect(early.error.code).toBe("not_yet_settleable");
    const snapshot = await ledger.getSnapshot();
    expect(snapshot.transfers["tr:1"].status).toBe("processing");

    const onTime = await ledger.advanceTransfer("tr:1", "settle", {
      now: easternInstant(DAY2, "16:30"),
      actor: "system",
    });
    expect(onTime.ok).toBe(true);
  });

  it("enforces dual approval above the threshold in the persistent ledger", async () => {
    const { ledger } = await fundedOrg(dollars(1_000_000));
    await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "treasury",
        amountCents: dollars(250_000),
        memo: "Large sweep",
      },
      { now: easternInstant(DAY1, "10:00"), actor: CONTROLLER },
    );
    await ledger.advanceTransfer("tr:1", "submit", {
      now: easternInstant(DAY1, "10:01"),
      actor: CONTROLLER,
    });
    const selfApproved = await ledger.advanceTransfer("tr:1", "approve", {
      now: easternInstant(DAY1, "10:05"),
      actor: CONTROLLER,
    });
    expect(selfApproved.ok).toBe(false);
    if (selfApproved.ok) return;
    expect(selfApproved.error.code).toBe("self_approval");
    const snapshot = await ledger.getSnapshot();
    expect(snapshot.transfers["tr:1"].status).toBe("pending_approval");
  });

  it("refuses to initiate beyond the derived available balance", async () => {
    const { ledger } = await fundedOrg(dollars(100));
    await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: dollars(500),
        memo: "Overdraw attempt",
      },
      { now: easternInstant(DAY1, "10:00") },
    );
    await ledger.advanceTransfer("tr:1", "submit", { now: easternInstant(DAY1, "10:01") });
    await ledger.advanceTransfer("tr:1", "approve", { now: easternInstant(DAY1, "10:02") });
    const initiated = await ledger.advanceTransfer("tr:1", "initiate", {
      now: easternInstant(DAY1, "10:03"),
    });
    expect(initiated.ok).toBe(false);
    if (initiated.ok) return;
    expect(initiated.error).toEqual({
      code: "insufficient_funds",
      accountId: "operating",
      availableCents: dollars(100),
      requestedCents: dollars(500),
    });
  });

  it("opens a T-bill position when a bill-intent transfer settles", async () => {
    const { ledger } = await fundedOrg(dollars(2_000_000));
    await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "treasury",
        amountCents: 984_375_00n, // $984,375.00 purchase price
        memo: "13-week T-bill ladder rung",
        bill: {
          term: "13-week",
          cusip: "912797TEST",
          faceValueCents: dollars(1_000_000),
          discountRate: "4.25",
          investmentRate: "4.38",
        },
      },
      { now: easternInstant(DAY1, "10:00") },
    );
    await ledger.advanceTransfer("tr:1", "submit", { now: easternInstant(DAY1, "10:01") });
    await ledger.advanceTransfer("tr:1", "approve", {
      now: easternInstant(DAY1, "10:05"),
      actor: CFO,
    });
    await ledger.advanceTransfer("tr:1", "initiate", { now: easternInstant(DAY1, "10:10") });
    const settled = await ledger.advanceTransfer("tr:1", "settle", {
      now: easternInstant(DAY1, "16:30"),
      actor: "system",
    });
    expect(settled.ok).toBe(true);

    const snapshot = await ledger.getSnapshot();
    expect(snapshot.positions).toHaveLength(1);
    const [position] = snapshot.positions;
    expect(position.status).toBe("open");
    expect(position.purchasePriceCents).toBe(984_375_00n);
    expect(position.faceValueCents).toBe(dollars(1_000_000));
    expect(position.purchaseDate).toBe(DAY1);
    expect(position.discountRate).toBe("4.25");
  });

  it("keeps organizations invisible to each other by construction", async () => {
    const [a, b] = await Promise.all([
      fundedOrg(dollars(1_000_000)),
      fundedOrg(dollars(2)),
    ]);
    await a.ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: dollars(10_000),
        memo: "Org A private sweep",
      },
      { now: easternInstant(DAY1, "10:00") },
    );

    // Same human-readable id space, disjoint data: org B has no tr:1 …
    const snapshotB = await b.ledger.getSnapshot();
    expect(snapshotB.transfers).toEqual({});
    expect(snapshotB.entries).toHaveLength(1);
    expect(snapshotB.entries[0].description).toBe("Opening equity wire");
    const balancesB = await b.ledger.getBalances();
    expect(balancesB.operating).toBe(dollars(2));

    // … and cannot act on org A's transfer even by guessing its id.
    const stolen = await b.ledger.advanceTransfer("tr:1", "submit", {
      now: easternInstant(DAY1, "10:30"),
    });
    expect(stolen.ok).toBe(false);
    if (stolen.ok) return;
    expect(stolen.error.code).toBe("transfer_not_found");

    // Org B minting its own transfer gets its own tr:1.
    const draftB = await b.ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "payroll",
        amountCents: 1n,
        memo: "Org B first transfer",
      },
      { now: easternInstant(DAY1, "11:00") },
    );
    expect(draftB.ok).toBe(true);
    if (!draftB.ok) return;
    expect(draftB.value.transfer.id).toBe("tr:1");
  });

  it("assigns dense per-org transfer ids under concurrent creation", async () => {
    const { ledger } = await fundedOrg(dollars(1_000));
    const results = await Promise.all(
      [1, 2, 3].map((n) =>
        ledger.createTransfer(
          {
            fromAccountId: "operating",
            toAccountId: "mmf",
            amountCents: BigInt(n),
            memo: `Concurrent draft ${n}`,
          },
          { now: easternInstant(DAY1, "10:00") },
        ),
      ),
    );
    const ids = results
      .map((r) => (r.ok ? r.value.transfer.id : "error"))
      .sort();
    expect(ids).toEqual(["tr:1", "tr:2", "tr:3"]);
  });

  it("records every transition as an append-only transfer event", async () => {
    const { ledger, orgId } = await fundedOrg(dollars(1_000_000));
    await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: dollars(1_000),
        memo: "Eventful sweep",
      },
      { now: easternInstant(DAY1, "10:00") },
    );
    await ledger.advanceTransfer("tr:1", "submit", { now: easternInstant(DAY1, "10:01") });
    await ledger.advanceTransfer("tr:1", "reject", {
      now: easternInstant(DAY1, "10:02"),
      actor: CFO,
      reason: "Hold until Q3",
    });

    const { rows } = await pool.query(
      `select seq, action, from_status, to_status, actor from transfer_events
       where org_id = $1 and transfer_id = 'tr:1' order by seq`,
      [orgId],
    );
    expect(rows).toEqual([
      { seq: 0, action: "draft", from_status: null, to_status: "draft", actor: CONTROLLER },
      { seq: 1, action: "submit", from_status: "draft", to_status: "pending_approval", actor: CONTROLLER },
      { seq: 2, action: "reject", from_status: "pending_approval", to_status: "rejected", actor: CFO },
    ]);
  });

  it("lets the database itself refuse edits to posted history", async () => {
    const { orgId } = await fundedOrg(dollars(1_000));
    await expect(
      pool.query(
        `update ledger_lines set amount_cents = amount_cents + 1 where org_id = $1`,
        [orgId],
      ),
    ).rejects.toThrow(/append-only/);
    await expect(
      pool.query(`delete from audit_events where org_id = $1`, [orgId]),
    ).rejects.toThrow(/append-only/);
    await expect(
      pool.query(`delete from ledger_entries where org_id = $1`, [orgId]),
    ).rejects.toThrow(/append-only/);
  });

  it("rejects illegal transitions against persisted state", async () => {
    const { ledger } = await fundedOrg(dollars(1_000));
    await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "mmf",
        amountCents: 100n,
        memo: "Draft only",
      },
      { now: easternInstant(DAY1, "10:00") },
    );
    const settled = await ledger.advanceTransfer("tr:1", "settle", {
      now: easternInstant(DAY3, "16:30"),
    });
    expect(settled.ok).toBe(false);
    if (settled.ok) return;
    expect(settled.error).toEqual({
      code: "illegal_transition",
      status: "draft",
      action: "settle",
    });
  });

  it("keeps failed transfers terminal with their reason", async () => {
    const { ledger } = await fundedOrg(dollars(10_000));
    await ledger.createTransfer(
      {
        fromAccountId: "operating",
        toAccountId: "payroll",
        amountCents: dollars(5_000),
        memo: "Doomed transfer",
      },
      { now: easternInstant(DAY1, "10:00") },
    );
    await ledger.advanceTransfer("tr:1", "submit", { now: easternInstant(DAY1, "10:01") });
    await ledger.advanceTransfer("tr:1", "approve", { now: easternInstant(DAY1, "10:02") });
    await ledger.advanceTransfer("tr:1", "initiate", { now: easternInstant(DAY1, "10:03") });
    const failed = await ledger.advanceTransfer("tr:1", "fail", {
      now: easternInstant(DAY1, "12:00"),
      reason: "Bank connection dropped",
    });
    expect(failed.ok).toBe(true);

    const snapshot = await ledger.getSnapshot();
    expect(snapshot.transfers["tr:1"].status).toBe("failed");
    expect(snapshot.transfers["tr:1"].failureReason).toBe("Bank connection dropped");
    // Failure posts no journal entry: the books never half-moved.
    expect(snapshot.entries).toHaveLength(1);
    const balances = await ledger.getBalances();
    expect(balances.operating).toBe(dollars(10_000));
    expect(balances.payroll).toBe(0n);
  });

  it("uses raw SQL to confirm cents are stored as BIGINT columns", async () => {
    const { rows } = await pool.query(
      `select data_type from information_schema.columns
       where table_name in ('ledger_lines', 'transfers', 'tbill_positions')
         and column_name like '%cents%'`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const row of rows) {
      expect(row.data_type).toBe("bigint");
    }
  });
});
