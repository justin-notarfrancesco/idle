/**
 * Organization membership service: create orgs, invite teammates by email,
 * accept/decline/revoke invitations, change roles, remove members.
 *
 * Design rules, shared with the ledger backend (`lib/ledger/postgres.ts`):
 *
 * - **Environment-free.** Every function takes a `Db` handle, so the
 *   integration suite points the whole module at a scratch database.
 * - **Serialized per org.** Every mutation locks the organization row first
 *   ({@link lockOrganizationRow}), which keeps the org's audit sequence dense
 *   and membership transitions race-free.
 * - **Everything is audited.** Each mutation appends an `org` audit event —
 *   who did what, when, from where — to the same append-only log the ledger
 *   writes. The log is why an org's activity view is never empty: creation
 *   itself is event zero.
 * - **Typed outcomes.** Domain failures (already a member, last owner,
 *   expired offer) return `{ ok: false, error }`, never throw — callers turn
 *   them into sentences. Only programming errors throw.
 *
 * Authorization is deliberately NOT here: callers (server actions) resolve
 * the acting member's role and check `can(role, …)` before calling in. The
 * service enforces invariants that must hold regardless of caller — an org
 * always has an owner, invitations only move forward, emails match.
 */

import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  organizationInvites,
  organizationMembers,
  organizations,
} from "@/lib/db/schema";
import {
  appendAuditEvents,
  lockOrganizationRow,
  provisionOrganizationTx,
  type Tx,
} from "@/lib/ledger/postgres";
import type { OrgRole } from "./roles";
import { ROLE_LABEL } from "./roles";

// ---------------------------------------------------------------------------
// Shapes

/** Who is acting, resolved by the caller from the authenticated session. */
export interface ActorIdentity {
  /** Clerk user id. */
  readonly userId: string;
  /** Primary email, lowercased — the audit log's "who". */
  readonly email: string | null;
  readonly name: string | null;
  /** Request origin (IP · client) — the audit log's "from where". */
  readonly source: string | null;
}

export interface OrgSummary {
  readonly orgId: string;
  readonly name: string;
  readonly role: OrgRole;
}

export interface OrgMember {
  readonly userId: string;
  readonly role: OrgRole;
  readonly email: string | null;
  readonly name: string | null;
  readonly joinedAt: string;
}

export type InviteStatus = "pending" | "accepted" | "declined" | "revoked";

export interface OrgInvite {
  readonly id: string;
  readonly orgId: string;
  readonly email: string;
  readonly role: "admin" | "viewer";
  readonly invitedBy: string;
  readonly status: InviteStatus;
  readonly createdAt: string;
}

/** A pending invite as the invitee sees it, joined to the org's name. */
export interface IncomingInvite extends OrgInvite {
  readonly orgName: string;
}

export type OrgServiceError =
  | "already_member"
  | "already_invited"
  | "invite_not_found"
  | "invite_not_pending"
  | "email_mismatch"
  | "member_not_found"
  | "last_owner"
  | "seat_limit";

export type OrgResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: OrgServiceError };

function ok<T>(value: T): OrgResult<T> {
  return { ok: true, value };
}

function err<T>(error: OrgServiceError): OrgResult<T> {
  return { ok: false, error };
}

/** The audit log's name for an actor: email when known, user id otherwise. */
export function actorLabel(actor: ActorIdentity): string {
  return actor.email ?? actor.userId;
}

function auditInput(
  actor: ActorIdentity,
  description: string,
  now: Date,
  refId?: string,
) {
  return {
    timestamp: now.toISOString(),
    actor: actorLabel(actor),
    kind: "org" as const,
    description,
    ...(refId !== undefined && { refId }),
    ...(actor.source !== null && { source: actor.source }),
  };
}

// ---------------------------------------------------------------------------
// Reads

export async function listUserOrgs(db: Db, userId: string): Promise<OrgSummary[]> {
  const rows = await db
    .select({
      orgId: organizationMembers.orgId,
      name: organizations.name,
      role: organizationMembers.role,
      joinedAt: organizationMembers.createdAt,
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.orgId))
    .where(eq(organizationMembers.userId, userId))
    .orderBy(asc(organizationMembers.createdAt), asc(organizationMembers.orgId));
  return rows.map((row) => ({
    orgId: row.orgId,
    name: row.name,
    role: row.role as OrgRole,
  }));
}

export async function getMembership(
  db: Db,
  orgId: string,
  userId: string,
): Promise<{ role: OrgRole } | null> {
  const [row] = await db
    .select({ role: organizationMembers.role })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.orgId, orgId),
        eq(organizationMembers.userId, userId),
      ),
    );
  return row === undefined ? null : { role: row.role as OrgRole };
}

export async function listMembers(db: Db, orgId: string): Promise<OrgMember[]> {
  const rows = await db
    .select()
    .from(organizationMembers)
    .where(eq(organizationMembers.orgId, orgId))
    .orderBy(asc(organizationMembers.createdAt), asc(organizationMembers.userId));
  return rows.map((row) => ({
    userId: row.userId,
    role: row.role as OrgRole,
    email: row.email,
    name: row.name,
    joinedAt: row.createdAt.toISOString(),
  }));
}

function rowToInvite(row: typeof organizationInvites.$inferSelect): OrgInvite {
  return {
    id: row.id,
    orgId: row.orgId,
    email: row.email,
    role: row.role as "admin" | "viewer",
    invitedBy: row.invitedBy,
    status: row.status as InviteStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

/** An org's open offers — what the members page lists and can revoke. */
export async function listPendingInvites(db: Db, orgId: string): Promise<OrgInvite[]> {
  const rows = await db
    .select()
    .from(organizationInvites)
    .where(
      and(
        eq(organizationInvites.orgId, orgId),
        eq(organizationInvites.status, "pending"),
      ),
    )
    .orderBy(asc(organizationInvites.createdAt), asc(organizationInvites.id));
  return rows.map(rowToInvite);
}

/** Pending invites addressed to any of `emails` — the invitee's join list. */
export async function listInvitesForEmails(
  db: Db,
  emails: readonly string[],
): Promise<IncomingInvite[]> {
  const normalized = emails.map((email) => email.toLowerCase());
  if (normalized.length === 0) return [];
  const rows = await db
    .select({
      invite: organizationInvites,
      orgName: organizations.name,
    })
    .from(organizationInvites)
    .innerJoin(organizations, eq(organizations.id, organizationInvites.orgId))
    .where(
      and(
        inArray(organizationInvites.email, normalized),
        eq(organizationInvites.status, "pending"),
      ),
    )
    .orderBy(asc(organizationInvites.createdAt), asc(organizationInvites.id));
  return rows.map((row) => ({ ...rowToInvite(row.invite), orgName: row.orgName }));
}

// ---------------------------------------------------------------------------
// Mutations

export interface CreateOrganizationInput {
  readonly name: string;
  readonly owner: ActorIdentity;
  readonly now?: Date;
}

/**
 * Provision an organization (owner membership + chart of accounts) and write
 * audit event zero: "Organization created".
 */
export async function createOrganization(
  db: Db,
  input: CreateOrganizationInput,
): Promise<string> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const orgId = await provisionOrganizationTx(tx, {
      name: input.name,
      ownerUserId: input.owner.userId,
      ownerEmail: input.owner.email ?? undefined,
      ownerName: input.owner.name ?? undefined,
    });
    await appendAuditEvents(tx, orgId, [
      auditInput(input.owner, `Organization “${input.name}” created`, now),
    ]);
    return orgId;
  });
}

export interface CreateInviteInput {
  readonly orgId: string;
  readonly email: string;
  readonly role: "admin" | "viewer";
  readonly actor: ActorIdentity;
  /**
   * The org's seat entitlement (members + open invitations), resolved by the
   * caller from the billing plan; `null` means unlimited. Checked under the
   * org row lock, so concurrent invites can't oversubscribe a plan.
   */
  readonly seatLimit?: number | null;
  readonly now?: Date;
}

/** Seats in use: members plus open invitations. Callers hold the org lock. */
async function countSeatsInUse(tx: Tx, orgId: string): Promise<number> {
  const members = await tx
    .select({ userId: organizationMembers.userId })
    .from(organizationMembers)
    .where(eq(organizationMembers.orgId, orgId));
  const pending = await tx
    .select({ id: organizationInvites.id })
    .from(organizationInvites)
    .where(
      and(
        eq(organizationInvites.orgId, orgId),
        eq(organizationInvites.status, "pending"),
      ),
    );
  return members.length + pending.length;
}

/**
 * Record an invitation. Fails when the address already belongs to a member
 * (best-effort — member emails are denormalized), already has a pending
 * offer, or the plan's seats are spoken for. Email delivery is the caller's
 * concern, layered on top.
 */
export async function createInvite(
  db: Db,
  input: CreateInviteInput,
): Promise<OrgResult<OrgInvite>> {
  const email = input.email.trim().toLowerCase();
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const seatLimit = input.seatLimit ?? null;
    if (seatLimit !== null && (await countSeatsInUse(tx, input.orgId)) >= seatLimit) {
      return err("seat_limit");
    }
    const [member] = await tx
      .select({ userId: organizationMembers.userId })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.orgId, input.orgId),
          eq(organizationMembers.email, email),
        ),
      );
    if (member !== undefined) return err("already_member");
    const [row] = await tx
      .insert(organizationInvites)
      .values({
        orgId: input.orgId,
        email,
        role: input.role,
        invitedBy: input.actor.userId,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning();
    if (row === undefined) return err("already_invited");
    await appendAuditEvents(tx, input.orgId, [
      auditInput(
        input.actor,
        `Invited ${email} as ${ROLE_LABEL[input.role].toLowerCase()}`,
        now,
        `invite:${row.id}`,
      ),
    ]);
    return ok(rowToInvite(row));
  });
}

export interface RevokeInviteInput {
  readonly orgId: string;
  readonly inviteId: string;
  readonly actor: ActorIdentity;
  readonly now?: Date;
}

export async function revokeInvite(
  db: Db,
  input: RevokeInviteInput,
): Promise<OrgResult<OrgInvite>> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const [row] = await tx
      .select()
      .from(organizationInvites)
      .where(
        and(
          eq(organizationInvites.id, input.inviteId),
          eq(organizationInvites.orgId, input.orgId),
        ),
      )
      .for("update");
    if (row === undefined) return err("invite_not_found");
    if (row.status !== "pending") return err("invite_not_pending");
    const [updated] = await tx
      .update(organizationInvites)
      .set({ status: "revoked", respondedAt: now })
      .where(eq(organizationInvites.id, row.id))
      .returning();
    await appendAuditEvents(tx, input.orgId, [
      auditInput(
        input.actor,
        `Revoked the invitation to ${row.email}`,
        now,
        `invite:${row.id}`,
      ),
    ]);
    return ok(rowToInvite(updated));
  });
}

export interface RespondToInviteInput {
  readonly inviteId: string;
  /** The responding user — must hold the invited address. */
  readonly user: ActorIdentity & { readonly emails: readonly string[] };
  /**
   * Resolves the org's seat entitlement (`null` = unlimited) once the invite
   * names its organization. Only *members* count here — the accepted invite
   * stops being pending in the same transaction, so a full-but-not-over org
   * can always convert an outstanding offer.
   */
  readonly getSeatLimit?: (orgId: string) => Promise<number | null>;
  readonly now?: Date;
}

/**
 * Accept an invitation: verify the responder holds the invited address, add
 * the membership at the invited role, and close the offer. Accepting while
 * already a member keeps the existing role (an invite never demotes).
 */
export async function acceptInvite(
  db: Db,
  input: RespondToInviteInput,
): Promise<OrgResult<{ orgId: string; role: OrgRole }>> {
  const now = input.now ?? new Date();
  const emails = input.user.emails.map((email) => email.toLowerCase());
  return db.transaction(async (tx) => {
    // Resolve the org first (plain read), then take locks in the fixed
    // order every mutation uses: org row, then invite row.
    const [found] = await tx
      .select({ orgId: organizationInvites.orgId })
      .from(organizationInvites)
      .where(eq(organizationInvites.id, input.inviteId));
    if (found === undefined) return err("invite_not_found");
    await lockOrganizationRow(tx, found.orgId);
    const [row] = await tx
      .select()
      .from(organizationInvites)
      .where(eq(organizationInvites.id, input.inviteId))
      .for("update");
    if (row === undefined) return err("invite_not_found");
    if (row.status !== "pending") return err("invite_not_pending");
    if (!emails.includes(row.email)) return err("email_mismatch");

    const invitedRole = row.role as OrgRole;
    const [existingMember] = await tx
      .select({ role: organizationMembers.role })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.orgId, row.orgId),
          eq(organizationMembers.userId, input.user.userId),
        ),
      );
    if (existingMember === undefined && input.getSeatLimit !== undefined) {
      const seatLimit = await input.getSeatLimit(row.orgId);
      if (seatLimit !== null) {
        const members = await tx
          .select({ userId: organizationMembers.userId })
          .from(organizationMembers)
          .where(eq(organizationMembers.orgId, row.orgId));
        if (members.length >= seatLimit) return err("seat_limit");
      }
    }
    if (existingMember === undefined) {
      await tx.insert(organizationMembers).values({
        orgId: row.orgId,
        userId: input.user.userId,
        role: invitedRole,
        email: input.user.email?.toLowerCase() ?? row.email,
        name: input.user.name,
        createdAt: now,
      });
    }
    const role = existingMember?.role ?? invitedRole;

    await tx
      .update(organizationInvites)
      .set({ status: "accepted", respondedAt: now, acceptedBy: input.user.userId })
      .where(eq(organizationInvites.id, row.id));
    await appendAuditEvents(tx, row.orgId, [
      auditInput(
        input.user,
        `${actorLabel(input.user)} joined as ${ROLE_LABEL[invitedRole].toLowerCase()}`,
        now,
        `invite:${row.id}`,
      ),
    ]);
    return ok({ orgId: row.orgId, role: role as OrgRole });
  });
}

/** Decline an invitation. Recorded in the org's audit log like every response. */
export async function declineInvite(
  db: Db,
  input: RespondToInviteInput,
): Promise<OrgResult<{ orgId: string }>> {
  const now = input.now ?? new Date();
  const emails = input.user.emails.map((email) => email.toLowerCase());
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ orgId: organizationInvites.orgId })
      .from(organizationInvites)
      .where(eq(organizationInvites.id, input.inviteId));
    if (found === undefined) return err("invite_not_found");
    await lockOrganizationRow(tx, found.orgId);
    const [row] = await tx
      .select()
      .from(organizationInvites)
      .where(eq(organizationInvites.id, input.inviteId))
      .for("update");
    if (row === undefined) return err("invite_not_found");
    if (row.status !== "pending") return err("invite_not_pending");
    if (!emails.includes(row.email)) return err("email_mismatch");
    await tx
      .update(organizationInvites)
      .set({ status: "declined", respondedAt: now })
      .where(eq(organizationInvites.id, row.id));
    await appendAuditEvents(tx, row.orgId, [
      auditInput(
        input.user,
        `${row.email} declined the invitation`,
        now,
        `invite:${row.id}`,
      ),
    ]);
    return ok({ orgId: row.orgId });
  });
}

export interface UpdateMemberRoleInput {
  readonly orgId: string;
  readonly targetUserId: string;
  readonly role: OrgRole;
  readonly actor: ActorIdentity;
  readonly now?: Date;
}

async function countOwners(tx: Tx, orgId: string): Promise<number> {
  const rows = await tx
    .select({ userId: organizationMembers.userId })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.orgId, orgId),
        eq(organizationMembers.role, "owner"),
      ),
    );
  return rows.length;
}

function memberLabel(member: { email: string | null; userId: string }): string {
  return member.email ?? member.userId;
}

/**
 * Change a member's role. Refuses to demote the last owner — an org without
 * an owner has no one who can manage it.
 */
export async function updateMemberRole(
  db: Db,
  input: UpdateMemberRoleInput,
): Promise<OrgResult<OrgMember>> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const [member] = await tx
      .select()
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.orgId, input.orgId),
          eq(organizationMembers.userId, input.targetUserId),
        ),
      );
    if (member === undefined) return err("member_not_found");
    const fromRole = member.role as OrgRole;
    if (fromRole === input.role) {
      return ok({
        userId: member.userId,
        role: fromRole,
        email: member.email,
        name: member.name,
        joinedAt: member.createdAt.toISOString(),
      });
    }
    if (fromRole === "owner" && (await countOwners(tx, input.orgId)) === 1) {
      return err("last_owner");
    }
    await tx
      .update(organizationMembers)
      .set({ role: input.role })
      .where(
        and(
          eq(organizationMembers.orgId, input.orgId),
          eq(organizationMembers.userId, input.targetUserId),
        ),
      );
    await appendAuditEvents(tx, input.orgId, [
      auditInput(
        input.actor,
        `Changed ${memberLabel(member)} from ${ROLE_LABEL[fromRole].toLowerCase()} to ${ROLE_LABEL[input.role].toLowerCase()}`,
        now,
      ),
    ]);
    return ok({
      userId: member.userId,
      role: input.role,
      email: member.email,
      name: member.name,
      joinedAt: member.createdAt.toISOString(),
    });
  });
}

export interface RemoveMemberInput {
  readonly orgId: string;
  readonly targetUserId: string;
  readonly actor: ActorIdentity;
  readonly now?: Date;
}

/** Remove a member. Refuses to remove the last owner. */
export async function removeMember(
  db: Db,
  input: RemoveMemberInput,
): Promise<OrgResult<{ userId: string }>> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockOrganizationRow(tx, input.orgId);
    const [member] = await tx
      .select()
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.orgId, input.orgId),
          eq(organizationMembers.userId, input.targetUserId),
        ),
      );
    if (member === undefined) return err("member_not_found");
    if (member.role === "owner" && (await countOwners(tx, input.orgId)) === 1) {
      return err("last_owner");
    }
    await tx
      .delete(organizationMembers)
      .where(
        and(
          eq(organizationMembers.orgId, input.orgId),
          eq(organizationMembers.userId, input.targetUserId),
        ),
      );
    const removedSelf = input.actor.userId === input.targetUserId;
    await appendAuditEvents(tx, input.orgId, [
      auditInput(
        input.actor,
        removedSelf
          ? `${memberLabel(member)} left the organization`
          : `Removed ${memberLabel(member)} (${ROLE_LABEL[member.role as OrgRole].toLowerCase()})`,
        now,
      ),
    ]);
    return ok({ userId: member.userId });
  });
}
