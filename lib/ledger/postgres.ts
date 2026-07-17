/**
 * The persistent, tenant-scoped implementation of {@link LedgerBackend} on
 * Neon Postgres (Drizzle). This is the real product's ledger; the Meridian
 * demo keeps the in-memory store.
 *
 * Design invariants, mirroring the in-memory implementation exactly:
 *
 * - **Same state machine.** Every mutation loads current facts, runs the pure
 *   transition functions from `transfers.ts`, and persists the returned
 *   {@link TransferOutcome}. No transition logic is duplicated here.
 * - **Atomic outcomes.** A transition and all its side records (journal
 *   entry + lines, transfer event, audit events, opened positions) commit in
 *   one transaction or not at all — the books cannot half-move.
 * - **Serialized per tenant.** Every mutation first locks the organization
 *   row (`SELECT … FOR UPDATE`). That serializes writers within an org —
 *   making dense audit/transfer sequence numbers race-free and double-applied
 *   transitions impossible — while different orgs never contend.
 * - **Tenant-scoped by construction.** A backend is bound to one `orgId` at
 *   creation and every statement filters on it. There is no code path that
 *   takes an org id per call, so a confused caller cannot read across orgs.
 * - **Money stays `bigint`.** Cents map to BIGINT columns end to end;
 *   balances are derived by SQL aggregation over journal lines, never stored.
 *
 * This module is environment-free (it takes a `Db` handle) so integration
 * tests can point it at a dedicated test database. App code reaches it
 * through the server-only `lib/ledger/server.ts`.
 */

import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  accounts,
  auditEvents,
  ledgerEntries,
  ledgerLines,
  organizationMembers,
  organizations,
  tbillPositions,
  transferEvents,
  transfers,
} from "@/lib/db/schema";
import { ACCOUNTS, ACCOUNT_IDS } from "./accounts";
import { journalAudit } from "./audit";
import type { LedgerBackend, LedgerSnapshot } from "./backend";
import { journalEntry, type JournalEntryInput } from "./journal";
import type { TransferActionOptions } from "./store";
import {
  approveTransfer,
  createTransferDraft,
  failTransfer,
  initiateTransfer,
  rejectTransfer,
  settleTransfer,
  submitTransfer,
  type TransferContext,
  type TransferDraftInput,
} from "./transfers";
import type {
  AccountId,
  AuditEvent,
  AuditEventInput,
  InternalAccountId,
  JournalEntry,
  TBillPosition,
  Transfer,
  TransferAction,
  TransferOutcome,
  TransferResult,
  TransferStatus,
} from "./types";

// `db.transaction` hands the callback a transaction-scoped handle with the
// same query surface as Db.
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// ---------------------------------------------------------------------------
// Shared per-organization primitives (also used by lib/orgs/service.ts)

/**
 * Lock the organization row (`SELECT … FOR UPDATE`), serializing all
 * mutations within the org for the rest of the transaction — dense audit and
 * transfer sequence numbers stay race-free, and different orgs never contend.
 * Throws on an unknown org.
 */
export async function lockOrganizationRow(
  tx: Tx,
  orgId: string,
): Promise<{ name: string; nextTransferSeq: number }> {
  const [org] = await tx
    .select({
      name: organizations.name,
      nextTransferSeq: organizations.nextTransferSeq,
    })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .for("update");
  if (org === undefined) {
    throw new Error(`Unknown organization ${orgId}`);
  }
  return org;
}

/**
 * Append audit events with dense per-org sequence numbers. The caller must
 * hold the org row lock ({@link lockOrganizationRow}) — that's what makes
 * `max(seq) + 1` race-free. `defaultSource` fills in request origin for
 * events the domain layer produced without one.
 */
export async function appendAuditEvents(
  tx: Tx,
  orgId: string,
  events: readonly AuditEventInput[],
  defaultSource?: string,
): Promise<void> {
  if (events.length === 0) return;
  const [row] = await tx
    .select({
      next: sql<string>`coalesce(max(${auditEvents.seq}) + 1, 0)`,
    })
    .from(auditEvents)
    .where(eq(auditEvents.orgId, orgId));
  let seq = BigInt(row.next);
  await tx.insert(auditEvents).values(
    events.map((event) => ({
      orgId,
      seq: seq++,
      timestamp: new Date(event.timestamp),
      actor: event.actor,
      kind: event.kind,
      description: event.description,
      refId: event.refId ?? null,
      source: event.source ?? defaultSource ?? null,
    })),
  );
}

// ---------------------------------------------------------------------------
// Provisioning

export interface ProvisionOrganizationInput {
  readonly name: string;
  /** Clerk user id of the creating owner. */
  readonly ownerUserId: string;
  /** Owner display identity, denormalized onto the membership row. */
  readonly ownerEmail?: string;
  readonly ownerName?: string;
}

/**
 * The transaction-scoped worker behind {@link provisionOrganization}, exposed
 * so callers that need more in the same transaction (lib/orgs/service.ts
 * appends the "organization created" audit event) can compose it.
 */
export async function provisionOrganizationTx(
  tx: Tx,
  input: ProvisionOrganizationInput,
): Promise<string> {
  const [org] = await tx
    .insert(organizations)
    .values({ name: input.name })
    .returning({ id: organizations.id });
  await tx.insert(organizationMembers).values({
    orgId: org.id,
    userId: input.ownerUserId,
    role: "owner",
    email: input.ownerEmail?.toLowerCase() ?? null,
    name: input.ownerName ?? null,
  });
  await tx.insert(accounts).values(
    ACCOUNT_IDS.map((id) => ({
      orgId: org.id,
      id,
      kind: ACCOUNTS[id].kind,
      displayName: ACCOUNTS[id].displayName,
      internal: ACCOUNTS[id].internal,
      normalBalance: ACCOUNTS[id].normalBalance,
    })),
  );
  return org.id;
}

/**
 * Create an organization with its owner membership and the standard chart of
 * accounts. Returns the new org id.
 */
export async function provisionOrganization(
  db: Db,
  input: ProvisionOrganizationInput,
): Promise<string> {
  return db.transaction(async (tx) => provisionOrganizationTx(tx, input));
}

// ---------------------------------------------------------------------------
// Row ↔ domain mapping

function rowToTransfer(row: typeof transfers.$inferSelect): Transfer {
  return Object.freeze({
    id: row.id,
    // Constrained on write: drafts only ever pass createTransferDraft, which
    // validates both endpoints are internal accounts.
    fromAccountId: row.fromAccountId as InternalAccountId,
    toAccountId: row.toAccountId as InternalAccountId,
    amountCents: row.amountCents,
    memo: row.memo,
    ...(row.billTerm !== null && {
      bill: Object.freeze({
        term: row.billTerm as TBillPosition["term"],
        cusip: row.billCusip!,
        faceValueCents: row.billFaceValueCents!,
        discountRate: row.billDiscountRate!,
        investmentRate: row.billInvestmentRate!,
      }),
    }),
    status: row.status as TransferStatus,
    createdAt: row.createdAt.toISOString(),
    ...(row.submittedBy !== null && { submittedBy: row.submittedBy }),
    ...(row.approvedBy !== null && { approvedBy: row.approvedBy }),
    ...(row.initiatedAt !== null && { initiatedAt: row.initiatedAt.toISOString() }),
    ...(row.expectedSettlementDate !== null && {
      expectedSettlementDate: row.expectedSettlementDate,
    }),
    ...(row.settledAt !== null && { settledAt: row.settledAt.toISOString() }),
    ...(row.rejectionReason !== null && { rejectionReason: row.rejectionReason }),
    ...(row.failureReason !== null && { failureReason: row.failureReason }),
  });
}

function transferToRow(orgId: string, transfer: Transfer): typeof transfers.$inferInsert {
  return {
    orgId,
    id: transfer.id,
    fromAccountId: transfer.fromAccountId,
    toAccountId: transfer.toAccountId,
    amountCents: transfer.amountCents,
    memo: transfer.memo,
    status: transfer.status,
    createdAt: new Date(transfer.createdAt),
    submittedBy: transfer.submittedBy ?? null,
    approvedBy: transfer.approvedBy ?? null,
    initiatedAt: transfer.initiatedAt !== undefined ? new Date(transfer.initiatedAt) : null,
    expectedSettlementDate: transfer.expectedSettlementDate ?? null,
    settledAt: transfer.settledAt !== undefined ? new Date(transfer.settledAt) : null,
    rejectionReason: transfer.rejectionReason ?? null,
    failureReason: transfer.failureReason ?? null,
    billTerm: transfer.bill?.term ?? null,
    billCusip: transfer.bill?.cusip ?? null,
    billFaceValueCents: transfer.bill?.faceValueCents ?? null,
    billDiscountRate: transfer.bill?.discountRate ?? null,
    billInvestmentRate: transfer.bill?.investmentRate ?? null,
  };
}

function rowToPosition(row: typeof tbillPositions.$inferSelect): TBillPosition {
  return Object.freeze({
    id: row.id,
    cusip: row.cusip,
    term: row.term as TBillPosition["term"],
    faceValueCents: row.faceValueCents,
    purchasePriceCents: row.purchasePriceCents,
    purchaseDate: row.purchaseDate,
    maturityDate: row.maturityDate,
    discountRate: row.discountRate,
    investmentRate: row.investmentRate,
    status: row.status as TBillPosition["status"],
  });
}

// ---------------------------------------------------------------------------
// Backend

/**
 * The persistent backend's full surface: everything in the shared interface,
 * plus posting journal entries directly. Transfers post their own entries via
 * the state machine; this is for economic events that arrive from outside it —
 * opening balances today, bank-sync imports later. The demo store has no
 * public equivalent (its history comes from the seed generator), which is why
 * this lives beside, not on, {@link LedgerBackend}.
 */
export interface PostgresLedgerBackend extends LedgerBackend {
  /**
   * Validate (balanced, positive amounts, known accounts — enforced by the
   * pure `journalEntry` constructor, which throws on violation) and append
   * one entry with its audit event.
   */
  postJournalEntry(input: JournalEntryInput, actor?: string): Promise<JournalEntry>;
}

export interface PostgresLedgerBackendOptions {
  /** The one organization this backend can see. */
  readonly orgId: string;
  /**
   * Actor recorded when a call doesn't name one — bind the authenticated
   * user here so no mutation is ever unattributed.
   */
  readonly actor: string;
  /**
   * Request origin (IP · client) stamped on every audit event this backend
   * writes — the "from where" of the audit trail. Omitted for contexts with
   * no request (tests, jobs).
   */
  readonly source?: string;
}

export function createPostgresLedgerBackend(
  db: Db,
  options: PostgresLedgerBackendOptions,
): PostgresLedgerBackend {
  const { orgId } = options;

  function ctx(actionOptions?: TransferActionOptions): TransferContext {
    return {
      now: actionOptions?.now ?? new Date(),
      actor: actionOptions?.actor ?? options.actor,
    };
  }

  /**
   * Run `fn` in a transaction that holds the organization row lock,
   * serializing all mutations within this org.
   */
  async function withOrgLock<T>(
    fn: (tx: Tx, org: { nextTransferSeq: number }) => Promise<T>,
  ): Promise<T> {
    return db.transaction(async (tx) => fn(tx, await lockOrganizationRow(tx, orgId)));
  }

  async function insertAudit(tx: Tx, events: readonly AuditEventInput[]): Promise<void> {
    await appendAuditEvents(tx, orgId, events, options.source);
  }

  async function insertEntries(tx: Tx, entries: readonly JournalEntry[]): Promise<void> {
    for (const entry of entries) {
      await tx.insert(ledgerEntries).values({
        orgId,
        id: entry.id,
        date: entry.date,
        postedAt: new Date(entry.postedAt),
        description: entry.description,
      });
      await tx.insert(ledgerLines).values(
        entry.lines.map((line, idx) => ({
          orgId,
          entryId: entry.id,
          idx,
          accountId: line.accountId,
          direction: line.direction,
          amountCents: line.amountCents,
        })),
      );
    }
  }

  /**
   * Persist one successful transition: the transfer projection, its
   * append-only transition event, and every side record the outcome carries.
   * Runs entirely inside the caller's org-locked transaction.
   */
  async function persistOutcome(
    tx: Tx,
    outcome: TransferOutcome,
    transition: {
      readonly action: TransferAction | "draft";
      readonly fromStatus: TransferStatus | null;
      readonly at: Date;
      readonly actor: string;
    },
  ): Promise<void> {
    const { transfer, entries, audit, positions } = outcome;

    if (transition.action === "draft") {
      await tx.insert(transfers).values(transferToRow(orgId, transfer));
    } else {
      await tx
        .update(transfers)
        .set(transferToRow(orgId, transfer))
        .where(and(eq(transfers.orgId, orgId), eq(transfers.id, transfer.id)));
    }

    const [eventCount] = await tx
      .select({ count: sql<string>`count(*)` })
      .from(transferEvents)
      .where(
        and(eq(transferEvents.orgId, orgId), eq(transferEvents.transferId, transfer.id)),
      );
    await tx.insert(transferEvents).values({
      orgId,
      transferId: transfer.id,
      seq: Number(eventCount.count),
      action: transition.action,
      fromStatus: transition.fromStatus,
      toStatus: transfer.status,
      actor: transition.actor,
      at: transition.at,
    });

    await insertEntries(tx, entries);

    if (positions !== undefined && positions.length > 0) {
      await tx.insert(tbillPositions).values(
        positions.map((position) => ({
          orgId,
          id: position.id,
          cusip: position.cusip,
          term: position.term,
          faceValueCents: position.faceValueCents,
          purchasePriceCents: position.purchasePriceCents,
          purchaseDate: position.purchaseDate,
          maturityDate: position.maturityDate,
          discountRate: position.discountRate,
          investmentRate: position.investmentRate,
          status: position.status,
        })),
      );
    }

    await insertAudit(tx, audit);
  }

  /** Available balance of one account, aggregated from journal lines. */
  async function accountBalance(tx: Tx, accountId: AccountId): Promise<bigint> {
    const [row] = await tx
      .select({
        balance: sql<string>`coalesce(sum(case when ${ledgerLines.direction} = ${accounts.normalBalance} then ${ledgerLines.amountCents} else -${ledgerLines.amountCents} end), 0)`,
      })
      .from(accounts)
      .leftJoin(
        ledgerLines,
        and(
          eq(ledgerLines.orgId, accounts.orgId),
          eq(ledgerLines.accountId, accounts.id),
        ),
      )
      .where(and(eq(accounts.orgId, orgId), eq(accounts.id, accountId)));
    return BigInt(row?.balance ?? "0");
  }

  return {
    async postJournalEntry(input: JournalEntryInput, actor?: string): Promise<JournalEntry> {
      const entry = journalEntry(input); // throws on any invariant violation
      await withOrgLock(async (tx) => {
        await insertEntries(tx, [entry]);
        await insertAudit(tx, [
          journalAudit({
            timestamp: entry.postedAt,
            actor: actor ?? options.actor,
            entryId: entry.id,
            description: entry.description,
          }),
        ]);
      });
      return entry;
    },

    async getSnapshot(): Promise<LedgerSnapshot> {
      const [entryRows, lineRows, transferRows, positionRows, auditRows] =
        await Promise.all([
          db
            .select()
            .from(ledgerEntries)
            .where(eq(ledgerEntries.orgId, orgId))
            .orderBy(asc(ledgerEntries.seq)),
          db
            .select()
            .from(ledgerLines)
            .where(eq(ledgerLines.orgId, orgId))
            .orderBy(asc(ledgerLines.entryId), asc(ledgerLines.idx)),
          db
            .select()
            .from(transfers)
            .where(eq(transfers.orgId, orgId))
            .orderBy(asc(transfers.createdAt), asc(transfers.id)),
          db
            .select()
            .from(tbillPositions)
            .where(eq(tbillPositions.orgId, orgId))
            .orderBy(asc(tbillPositions.purchaseDate), asc(tbillPositions.id)),
          db
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.orgId, orgId))
            .orderBy(asc(auditEvents.seq)),
        ]);

      const linesByEntry = new Map<string, (typeof lineRows)[number][]>();
      for (const line of lineRows) {
        const bucket = linesByEntry.get(line.entryId);
        if (bucket === undefined) linesByEntry.set(line.entryId, [line]);
        else bucket.push(line);
      }

      const entries: JournalEntry[] = entryRows.map((row) =>
        Object.freeze({
          id: row.id,
          date: row.date,
          postedAt: row.postedAt.toISOString(),
          description: row.description,
          lines: Object.freeze(
            (linesByEntry.get(row.id) ?? []).map((line) =>
              Object.freeze({
                accountId: line.accountId as AccountId,
                direction: line.direction as "debit" | "credit",
                amountCents: line.amountCents,
              }),
            ),
          ),
        }),
      );

      const transferMap: Record<string, Transfer> = {};
      for (const row of transferRows) {
        transferMap[row.id] = rowToTransfer(row);
      }

      const auditLog: AuditEvent[] = auditRows.map((row) =>
        Object.freeze({
          seq: Number(row.seq),
          timestamp: row.timestamp.toISOString(),
          actor: row.actor,
          kind: row.kind as AuditEvent["kind"],
          description: row.description,
          ...(row.refId !== null && { refId: row.refId }),
          ...(row.source !== null && { source: row.source }),
        }),
      );

      return {
        entries: Object.freeze(entries),
        auditLog: Object.freeze(auditLog),
        transfers: Object.freeze(transferMap),
        positions: Object.freeze(positionRows.map(rowToPosition)),
      };
    },

    async getBalances(): Promise<Record<AccountId, bigint>> {
      const rows = await db
        .select({
          accountId: accounts.id,
          balance: sql<string>`coalesce(sum(case when ${ledgerLines.direction} = ${accounts.normalBalance} then ${ledgerLines.amountCents} else -${ledgerLines.amountCents} end), 0)`,
        })
        .from(accounts)
        .leftJoin(
          ledgerLines,
          and(
            eq(ledgerLines.orgId, accounts.orgId),
            eq(ledgerLines.accountId, accounts.id),
          ),
        )
        .where(eq(accounts.orgId, orgId))
        .groupBy(accounts.id);
      const balances = Object.fromEntries(
        ACCOUNT_IDS.map((id) => [id, 0n]),
      ) as Record<AccountId, bigint>;
      for (const row of rows) {
        balances[row.accountId as AccountId] = BigInt(row.balance);
      }
      return balances;
    },

    async createTransfer(
      input: Omit<TransferDraftInput, "id">,
      actionOptions?: TransferActionOptions,
    ): Promise<TransferResult> {
      const context = ctx(actionOptions);
      return withOrgLock(async (tx, org) => {
        const result = createTransferDraft(
          { ...input, id: `tr:${org.nextTransferSeq}` },
          context,
        );
        if (!result.ok) return result;
        await tx
          .update(organizations)
          .set({ nextTransferSeq: org.nextTransferSeq + 1 })
          .where(eq(organizations.id, orgId));
        await persistOutcome(tx, result.value, {
          action: "draft",
          fromStatus: null,
          at: context.now,
          actor: context.actor,
        });
        return result;
      });
    },

    async advanceTransfer(
      transferId: string,
      action: TransferAction,
      actionOptions?: TransferActionOptions,
    ): Promise<TransferResult> {
      const context = ctx(actionOptions);
      const reason = actionOptions?.reason ?? "No reason given";
      return withOrgLock(async (tx) => {
        const [row] = await tx
          .select()
          .from(transfers)
          .where(and(eq(transfers.orgId, orgId), eq(transfers.id, transferId)));
        if (row === undefined) {
          return {
            ok: false as const,
            error: { code: "transfer_not_found" as const, transferId },
          };
        }
        const transfer = rowToTransfer(row);

        let result: TransferResult;
        switch (action) {
          case "submit":
            result = submitTransfer(transfer, context);
            break;
          case "approve":
            result = approveTransfer(transfer, context);
            break;
          case "reject":
            result = rejectTransfer(transfer, context, reason);
            break;
          case "initiate": {
            const available = await accountBalance(tx, transfer.fromAccountId);
            result = initiateTransfer(transfer, context, available);
            break;
          }
          case "settle":
            result = settleTransfer(transfer, context);
            break;
          case "fail":
            result = failTransfer(transfer, context, reason);
            break;
        }

        if (!result.ok) return result;
        await persistOutcome(tx, result.value, {
          action,
          fromStatus: transfer.status,
          at: context.now,
          actor: context.actor,
        });
        return result;
      });
    },
  };
}
