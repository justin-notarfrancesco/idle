/**
 * Drizzle schema for Idle's persistent ledger (Neon Postgres).
 *
 * Design rules, inherited from ARCHITECTURE.md and enforced here in DDL:
 *
 * - **Money is integer cents.** Every monetary column is `BIGINT` and maps to
 *   a TypeScript `bigint` (`mode: "bigint"`). No numeric/float column exists
 *   anywhere money flows. Rates stay decimal strings (`text`), parsed only at
 *   the edges.
 * - **Tenancy is structural.** Every customer-data table carries `org_id`,
 *   and every foreign key is composite on `(org_id, …)` — a row physically
 *   cannot reference another organization's data. The query layer
 *   (`lib/ledger/postgres.ts`) additionally scopes every statement by the
 *   org id it was constructed with.
 * - **The books are facts, not state.** `ledger_entries`/`ledger_lines`,
 *   `audit_events`, and `transfer_events` are append-only — enforced by
 *   triggers in the checked-in migration, not just by convention. Balances
 *   are never stored; they are always derived from lines.
 * - **Transfers are event-sourced.** The `transfers` row is a projection of
 *   the state machine in `lib/ledger/transfers.ts`; every transition is also
 *   recorded as an immutable `transfer_events` row (who, when, from → to).
 *
 * Timestamps are `timestamptz` and cross the boundary as `Date`, converted
 * to/from the domain's ISO strings in the query layer. Calendar dates
 * (posting dates, settlement dates) are `date` columns as ISO `YYYY-MM-DD`
 * strings — they are wall-calendar facts, not instants.
 */

import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Organizations and membership

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /**
   * Per-org counter behind human-readable transfer ids (`tr:1`, `tr:2`, …).
   * Only ever read and bumped inside a transaction that holds the org row
   * lock, so ids are dense per organization.
   */
  nextTransferSeq: integer("next_transfer_seq").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

/** users ↔ orgs. `user_id` is the Clerk user id — users live in Clerk. */
export const organizationMembers = pgTable(
  "organization_members",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: text("user_id").notNull(),
    role: text("role").notNull().default("owner"),
    /**
     * Display identity, denormalized from Clerk at join time so member lists
     * and duplicate-invite checks never need a Clerk API call. Email is
     * stored lowercased. Both stay nullable — Clerk owns the truth.
     */
    email: text("email"),
    name: text("name"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.userId] }),
    index("organization_members_user_idx").on(t.userId),
    check(
      "organization_members_role_check",
      sql`${t.role} in ('owner', 'admin', 'viewer')`,
    ),
  ],
);

/**
 * Invitations to join an organization, addressed by email. The row is the
 * source of truth for membership offers: delivery (a Clerk invitation email)
 * is best-effort on top, and a signed-in user whose verified email matches a
 * pending row can always accept in-app. Unlike the books this is a mutable
 * workflow record — `status` moves pending → accepted/declined/revoked, and
 * every move writes an `org` audit event.
 */
export const organizationInvites = pgTable(
  "organization_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    /** Invitee address, always stored lowercased. */
    email: text("email").notNull(),
    /** Role granted on acceptance. Owners are never invited — only made. */
    role: text("role").notNull(),
    /** Clerk user id of the inviting member. */
    invitedBy: text("invited_by").notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    respondedAt: timestamp("responded_at", { withTimezone: true, mode: "date" }),
    /** Clerk user id that accepted, once `status` is `accepted`. */
    acceptedBy: text("accepted_by"),
  },
  (t) => [
    index("organization_invites_org_idx").on(t.orgId),
    index("organization_invites_email_idx").on(t.email),
    // One live offer per address per org; history rows don't collide.
    uniqueIndex("organization_invites_pending_unique")
      .on(t.orgId, t.email)
      .where(sql`${t.status} = 'pending'`),
    check(
      "organization_invites_role_check",
      sql`${t.role} in ('admin', 'viewer')`,
    ),
    check(
      "organization_invites_status_check",
      sql`${t.status} in ('pending', 'accepted', 'declined', 'revoked')`,
    ),
    check(
      "organization_invites_email_lowercase_check",
      sql`${t.email} = lower(${t.email})`,
    ),
  ],
);

/**
 * One row per organization that has ever touched Stripe. Absence of a row —
 * the common case — means the free Starter plan; `lib/billing` resolves it
 * that way, so nothing is written until a checkout begins. `plan` is what
 * entitlement checks read, and only the signature-verified webhook (or an
 * operator, for `scale`) writes it — never a success redirect.
 */
export const organizationBilling = pgTable(
  "organization_billing",
  {
    orgId: uuid("org_id")
      .primaryKey()
      .references(() => organizations.id),
    stripeCustomerId: text("stripe_customer_id").notNull(),
    stripeSubscriptionId: text("stripe_subscription_id"),
    plan: text("plan").notNull().default("starter"),
    /** Raw Stripe subscription status, kept for support/debugging. */
    subscriptionStatus: text("subscription_status"),
    currentPeriodEnd: timestamp("current_period_end", {
      withTimezone: true,
      mode: "date",
    }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("organization_billing_customer_unique").on(t.stripeCustomerId),
    check(
      "organization_billing_plan_check",
      sql`${t.plan} in ('starter', 'growth', 'scale')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Chart of accounts

export const accounts = pgTable(
  "accounts",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    /** Domain account id (`operating`, `ext:revenue`, …), unique per org. */
    id: text("id").notNull(),
    kind: text("kind").notNull(),
    displayName: text("display_name").notNull(),
    internal: boolean("internal").notNull(),
    /** Which direction increases the balance — drives derivation. */
    normalBalance: text("normal_balance").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.id] }),
    check(
      "accounts_kind_check",
      sql`${t.kind} in ('checking', 'treasury', 'money_market', 'external')`,
    ),
    check(
      "accounts_normal_balance_check",
      sql`${t.normalBalance} in ('debit', 'credit')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Journal (append-only — see the trigger in the migration)

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    /** Domain entry id (`je:tr:1:settle`, …), unique per org. */
    id: text("id").notNull(),
    /** Global append order; snapshot reads sort by it. */
    seq: bigserial("seq", { mode: "bigint" }).notNull().unique(),
    /** Effective (posting) date. */
    date: date("date", { mode: "string" }).notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true, mode: "date" }).notNull(),
    description: text("description").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.id] })],
);

export const ledgerLines = pgTable(
  "ledger_lines",
  {
    orgId: uuid("org_id").notNull(),
    entryId: text("entry_id").notNull(),
    /** Position of the line within its entry. */
    idx: smallint("idx").notNull(),
    accountId: text("account_id").notNull(),
    direction: text("direction").notNull(),
    /** Always positive integer cents; direction carries the sign. */
    amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.entryId, t.idx] }),
    foreignKey({
      columns: [t.orgId, t.entryId],
      foreignColumns: [ledgerEntries.orgId, ledgerEntries.id],
      name: "ledger_lines_entry_fk",
    }),
    foreignKey({
      columns: [t.orgId, t.accountId],
      foreignColumns: [accounts.orgId, accounts.id],
      name: "ledger_lines_account_fk",
    }),
    index("ledger_lines_account_idx").on(t.orgId, t.accountId),
    check("ledger_lines_direction_check", sql`${t.direction} in ('debit', 'credit')`),
    check("ledger_lines_amount_positive_check", sql`${t.amountCents} > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Transfers (projection) + transfer events (append-only source of truth)

export const transfers = pgTable(
  "transfers",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    /** Domain transfer id (`tr:1`, …), unique per org. */
    id: text("id").notNull(),
    fromAccountId: text("from_account_id").notNull(),
    toAccountId: text("to_account_id").notNull(),
    amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(),
    memo: text("memo").notNull(),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    submittedBy: text("submitted_by"),
    approvedBy: text("approved_by"),
    initiatedAt: timestamp("initiated_at", { withTimezone: true, mode: "date" }),
    /**
     * Stamped at initiation from the 2 PM ET sweep cutoff
     * (`SWEEP_CUTOFF_ET`) — a calendar fact recorded once, never recomputed.
     */
    expectedSettlementDate: date("expected_settlement_date", { mode: "string" }),
    settledAt: timestamp("settled_at", { withTimezone: true, mode: "date" }),
    rejectionReason: text("rejection_reason"),
    failureReason: text("failure_reason"),
    // T-bill purchase intent, flattened so the face value stays a BIGINT
    // (jsonb cannot hold a bigint losslessly). All five are set together.
    billTerm: text("bill_term"),
    billCusip: text("bill_cusip"),
    billFaceValueCents: bigint("bill_face_value_cents", { mode: "bigint" }),
    billDiscountRate: text("bill_discount_rate"),
    billInvestmentRate: text("bill_investment_rate"),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.id] }),
    foreignKey({
      columns: [t.orgId, t.fromAccountId],
      foreignColumns: [accounts.orgId, accounts.id],
      name: "transfers_from_account_fk",
    }),
    foreignKey({
      columns: [t.orgId, t.toAccountId],
      foreignColumns: [accounts.orgId, accounts.id],
      name: "transfers_to_account_fk",
    }),
    index("transfers_status_idx").on(t.orgId, t.status),
    check(
      "transfers_status_check",
      sql`${t.status} in ('draft', 'pending_approval', 'approved', 'processing', 'settled', 'rejected', 'failed')`,
    ),
    check("transfers_amount_positive_check", sql`${t.amountCents} > 0`),
    check("transfers_accounts_differ_check", sql`${t.fromAccountId} <> ${t.toAccountId}`),
    check(
      "transfers_bill_all_or_none_check",
      sql`(${t.billTerm} is null) = (${t.billCusip} is null) and (${t.billTerm} is null) = (${t.billFaceValueCents} is null) and (${t.billTerm} is null) = (${t.billDiscountRate} is null) and (${t.billTerm} is null) = (${t.billInvestmentRate} is null)`,
    ),
  ],
);

export const transferEvents = pgTable(
  "transfer_events",
  {
    orgId: uuid("org_id").notNull(),
    transferId: text("transfer_id").notNull(),
    /** Dense per transfer, starting at 0 (the draft). */
    seq: smallint("seq").notNull(),
    action: text("action").notNull(),
    /** Status before the transition; null for the draft event. */
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    actor: text("actor").notNull(),
    at: timestamp("at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.transferId, t.seq] }),
    foreignKey({
      columns: [t.orgId, t.transferId],
      foreignColumns: [transfers.orgId, transfers.id],
      name: "transfer_events_transfer_fk",
    }),
    check(
      "transfer_events_action_check",
      sql`${t.action} in ('draft', 'submit', 'approve', 'reject', 'initiate', 'settle', 'fail')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Audit log (append-only)

export const auditEvents = pgTable(
  "audit_events",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    /** Dense per org — assigned under the org row lock. */
    seq: bigint("seq", { mode: "bigint" }).notNull(),
    timestamp: timestamp("timestamp", { withTimezone: true, mode: "date" }).notNull(),
    actor: text("actor").notNull(),
    kind: text("kind").notNull(),
    description: text("description").notNull(),
    refId: text("ref_id"),
    /** Where the action came from (IP · client), when the request knew it. */
    source: text("source"),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.seq] }),
    check(
      "audit_events_kind_check",
      sql`${t.kind} in ('journal_entry', 'transfer_transition', 'demo', 'org')`,
    ),
    check("audit_events_seq_nonnegative_check", sql`${t.seq} >= 0`),
  ],
);

// ---------------------------------------------------------------------------
// T-bill positions

export const tbillPositions = pgTable(
  "tbill_positions",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    /** Domain position id (`tb:tr:1`, …), unique per org. */
    id: text("id").notNull(),
    cusip: text("cusip").notNull(),
    term: text("term").notNull(),
    faceValueCents: bigint("face_value_cents", { mode: "bigint" }).notNull(),
    purchasePriceCents: bigint("purchase_price_cents", { mode: "bigint" }).notNull(),
    purchaseDate: date("purchase_date", { mode: "string" }).notNull(),
    maturityDate: date("maturity_date", { mode: "string" }).notNull(),
    /** Decimal percent strings — rates are never floats (ARCHITECTURE.md §1). */
    discountRate: text("discount_rate").notNull(),
    investmentRate: text("investment_rate").notNull(),
    status: text("status").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.id] }),
    check("tbill_positions_status_check", sql`${t.status} in ('open', 'matured')`),
    check(
      "tbill_positions_amounts_check",
      sql`${t.faceValueCents} > 0 and ${t.purchasePriceCents} > 0 and ${t.faceValueCents} > ${t.purchasePriceCents}`,
    ),
  ],
);
