/**
 * Integration tests for the organization service, against a REAL Postgres —
 * same harness as `lib/ledger/postgres.test.ts`: they run only when
 * `TEST_DATABASE_URL` is set (a Neon branch per PR in CI, any scratch
 * database locally), apply migrations idempotently, and never truncate —
 * each test provisions its own organizations.
 */

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createDb, type Db } from "@/lib/db/client";
import { createPostgresLedgerBackend } from "@/lib/ledger/postgres";
import type { ActorIdentity } from "./service";
import {
  acceptInvite,
  actorLabel,
  createInvite,
  createOrganization,
  declineInvite,
  getMembership,
  listInvitesForEmails,
  listMembers,
  listPendingInvites,
  listUserOrgs,
  removeMember,
  revokeInvite,
  updateMemberRole,
} from "./service";
import { guardLedger } from "./guard";

const url = process.env.TEST_DATABASE_URL;

let counter = 0;
function person(prefix: string): ActorIdentity & { emails: readonly string[] } {
  const n = ++counter;
  const email = `${prefix}-${n}-${process.pid}@example.com`;
  return {
    userId: `user_${prefix}_${n}_${process.pid}`,
    email,
    name: `${prefix} ${n}`,
    emails: [email],
    source: "203.0.113.9 · Chrome on macOS",
  };
}

describe.skipIf(url === undefined)("organization service", () => {
  let db: Db;
  let pool: Pool;

  beforeAll(async () => {
    ({ db, pool } = createDb({ connectionString: url! }));
    await migrate(db, { migrationsFolder: "drizzle" });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("creating an org provisions the owner and writes audit event zero, source included", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Event Zero Co", owner });

    const membership = await getMembership(db, orgId, owner.userId);
    expect(membership).toEqual({ role: "owner" });

    const members = await listMembers(db, orgId);
    expect(members).toHaveLength(1);
    expect(members[0].email).toBe(owner.email);

    const ledger = createPostgresLedgerBackend(db, { orgId, actor: "test" });
    const { auditLog } = await ledger.getSnapshot();
    expect(auditLog).toHaveLength(1);
    expect(auditLog[0]).toMatchObject({
      seq: 0,
      kind: "org",
      actor: owner.email,
      source: "203.0.113.9 · Chrome on macOS",
    });
    expect(auditLog[0].description).toContain("Event Zero Co");
  });

  it("invite → accept adds the membership at the invited role and audits both sides", async () => {
    const owner = person("owner");
    const invitee = person("viewer");
    const orgId = await createOrganization(db, { name: "Invite Co", owner });

    const invite = await createInvite(db, {
      orgId,
      email: invitee.email!.toUpperCase(), // normalized on write
      role: "viewer",
      actor: owner,
    });
    expect(invite.ok).toBe(true);

    // The invitee sees it addressed to them, joined to the org name.
    const incoming = await listInvitesForEmails(db, invitee.emails);
    expect(incoming).toHaveLength(1);
    expect(incoming[0].orgName).toBe("Invite Co");

    const accepted = await acceptInvite(db, {
      inviteId: incoming[0].id,
      user: invitee,
    });
    expect(accepted).toEqual({ ok: true, value: { orgId, role: "viewer" } });

    expect(await getMembership(db, orgId, invitee.userId)).toEqual({
      role: "viewer",
    });
    expect(await listPendingInvites(db, orgId)).toHaveLength(0);
    expect(await listUserOrgs(db, invitee.userId)).toEqual([
      { orgId, name: "Invite Co", role: "viewer" },
    ]);

    const { auditLog } = await createPostgresLedgerBackend(db, {
      orgId,
      actor: "test",
    }).getSnapshot();
    expect(auditLog.map((event) => event.kind)).toEqual(["org", "org", "org"]);
    expect(auditLog[1].description).toContain("Invited");
    expect(auditLog[2].description).toContain("joined as viewer");
    expect(auditLog[2].actor).toBe(actorLabel(invitee));
  });

  it("a member's address can't be invited again, nor doubly invited", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "Dup Co", owner });

    expect(
      await createInvite(db, { orgId, email: owner.email!, role: "admin", actor: owner }),
    ).toEqual({ ok: false, error: "already_member" });

    const other = `pending-${counter}-${process.pid}@example.com`;
    const first = await createInvite(db, { orgId, email: other, role: "viewer", actor: owner });
    expect(first.ok).toBe(true);
    expect(
      await createInvite(db, { orgId, email: other, role: "admin", actor: owner }),
    ).toEqual({ ok: false, error: "already_invited" });
  });

  it("a revoked invite can't be accepted; the wrong email can't accept at all", async () => {
    const owner = person("owner");
    const invitee = person("admin");
    const stranger = person("stranger");
    const orgId = await createOrganization(db, { name: "Revoke Co", owner });

    const invite = await createInvite(db, {
      orgId,
      email: invitee.email!,
      role: "admin",
      actor: owner,
    });
    if (!invite.ok) throw new Error("invite failed");

    expect(
      await acceptInvite(db, { inviteId: invite.value.id, user: stranger }),
    ).toEqual({ ok: false, error: "email_mismatch" });

    const revoked = await revokeInvite(db, {
      orgId,
      inviteId: invite.value.id,
      actor: owner,
    });
    expect(revoked.ok).toBe(true);
    expect(
      await acceptInvite(db, { inviteId: invite.value.id, user: invitee }),
    ).toEqual({ ok: false, error: "invite_not_pending" });
    // After revocation the invitee no longer sees the offer.
    expect(await listInvitesForEmails(db, invitee.emails)).toHaveLength(0);
  });

  it("declining closes the offer without granting membership", async () => {
    const owner = person("owner");
    const invitee = person("viewer");
    const orgId = await createOrganization(db, { name: "Decline Co", owner });
    const invite = await createInvite(db, {
      orgId,
      email: invitee.email!,
      role: "viewer",
      actor: owner,
    });
    if (!invite.ok) throw new Error("invite failed");

    const declined = await declineInvite(db, {
      inviteId: invite.value.id,
      user: invitee,
    });
    expect(declined.ok).toBe(true);
    expect(await getMembership(db, orgId, invitee.userId)).toBeNull();
    // …and the same address can be invited again afterwards.
    expect(
      await createInvite(db, { orgId, email: invitee.email!, role: "viewer", actor: owner }),
    ).toMatchObject({ ok: true });
  });

  it("roles change with an audit trail, but never off the last owner", async () => {
    const owner = person("owner");
    const teammate = person("admin");
    const orgId = await createOrganization(db, { name: "Role Co", owner });
    const invite = await createInvite(db, {
      orgId,
      email: teammate.email!,
      role: "viewer",
      actor: owner,
    });
    if (!invite.ok) throw new Error("invite failed");
    await acceptInvite(db, { inviteId: invite.value.id, user: teammate });

    // Sole owner can't demote themselves…
    expect(
      await updateMemberRole(db, {
        orgId,
        targetUserId: owner.userId,
        role: "viewer",
        actor: owner,
      }),
    ).toEqual({ ok: false, error: "last_owner" });
    // …nor be removed.
    expect(
      await removeMember(db, { orgId, targetUserId: owner.userId, actor: owner }),
    ).toEqual({ ok: false, error: "last_owner" });

    // Promote the teammate to owner, then the original owner may step down.
    const promoted = await updateMemberRole(db, {
      orgId,
      targetUserId: teammate.userId,
      role: "owner",
      actor: owner,
    });
    expect(promoted).toMatchObject({ ok: true, value: { role: "owner" } });
    const demoted = await updateMemberRole(db, {
      orgId,
      targetUserId: owner.userId,
      role: "viewer",
      actor: teammate,
    });
    expect(demoted).toMatchObject({ ok: true, value: { role: "viewer" } });
  });

  it("removing a member is audited; a viewer's guarded ledger refuses to move money", async () => {
    const owner = person("owner");
    const viewer = person("viewer");
    const orgId = await createOrganization(db, { name: "Guard Co", owner });
    const invite = await createInvite(db, {
      orgId,
      email: viewer.email!,
      role: "viewer",
      actor: owner,
    });
    if (!invite.ok) throw new Error("invite failed");
    await acceptInvite(db, { inviteId: invite.value.id, user: viewer });

    // The full stack: a Postgres backend bound to the viewer, guarded by role.
    const guarded = guardLedger(
      createPostgresLedgerBackend(db, { orgId, actor: viewer.email! }),
      "viewer",
    );
    const attempt = await guarded.createTransfer({
      fromAccountId: "operating",
      toAccountId: "mmf",
      amountCents: 100_00n,
      memo: "should never post",
    });
    expect(attempt).toEqual({
      ok: false,
      error: { code: "forbidden", role: "viewer" },
    });
    const { transfers } = await guarded.getSnapshot();
    expect(Object.keys(transfers)).toHaveLength(0);

    const removed = await removeMember(db, {
      orgId,
      targetUserId: viewer.userId,
      actor: owner,
    });
    expect(removed.ok).toBe(true);
    expect(await getMembership(db, orgId, viewer.userId)).toBeNull();

    const { auditLog } = await createPostgresLedgerBackend(db, {
      orgId,
      actor: "test",
    }).getSnapshot();
    // created, invited, joined, removed — dense seq, nothing dropped.
    expect(auditLog.map((event) => event.seq)).toEqual([0, 1, 2, 3]);
    expect(auditLog[3].description).toContain("Removed");
  });

  it("accepting while already a member keeps the existing (higher) role", async () => {
    const owner = person("owner");
    const teammate = person("admin");
    const orgId = await createOrganization(db, { name: "NoDemote Co", owner });

    const first = await createInvite(db, {
      orgId,
      email: teammate.email!,
      role: "admin",
      actor: owner,
    });
    if (!first.ok) throw new Error("invite failed");
    await acceptInvite(db, { inviteId: first.value.id, user: teammate });

    const second = await createInvite(db, {
      orgId,
      email: `${teammate.userId}-alias@example.com`,
      role: "viewer",
      actor: owner,
    });
    if (!second.ok) throw new Error("invite failed");
    const accepted = await acceptInvite(db, {
      inviteId: second.value.id,
      user: { ...teammate, emails: [`${teammate.userId}-alias@example.com`] },
    });
    expect(accepted).toMatchObject({ ok: true, value: { role: "admin" } });
  });

  it("a seat limit counts members plus open invitations at invite time", async () => {
    const owner = person("owner");
    const orgId = await createOrganization(db, { name: "TwoSeats Co", owner });

    // Seat 2 of 2: one member (the owner) + this pending invite.
    const first = await createInvite(db, {
      orgId,
      email: person("viewer").email!,
      role: "viewer",
      actor: owner,
      seatLimit: 2,
    });
    expect(first.ok).toBe(true);

    const overflow = await createInvite(db, {
      orgId,
      email: person("viewer").email!,
      role: "viewer",
      actor: owner,
      seatLimit: 2,
    });
    expect(overflow).toEqual({ ok: false, error: "seat_limit" });

    // Unlimited (null) and absent limits never block.
    const unlimited = await createInvite(db, {
      orgId,
      email: person("viewer").email!,
      role: "viewer",
      actor: owner,
      seatLimit: null,
    });
    expect(unlimited.ok).toBe(true);
  });

  it("accepting is blocked only when members alone fill the seats", async () => {
    const owner = person("owner");
    const invitee = person("viewer");
    const orgId = await createOrganization(db, { name: "FullHouse Co", owner });

    const invite = await createInvite(db, {
      orgId,
      email: invitee.email!,
      role: "viewer",
      actor: owner,
      seatLimit: 2,
    });
    if (!invite.ok) throw new Error("invite failed");

    // Owner + pending invite = 2 of 2 seats; converting the offer is fine
    // because only members count at accept time.
    const accepted = await acceptInvite(db, {
      inviteId: invite.value.id,
      user: invitee,
      getSeatLimit: async () => 2,
    });
    expect(accepted.ok).toBe(true);

    // Now 2 members. A leftover offer (created before a downgrade, say)
    // cannot be converted any more.
    const late = await createInvite(db, {
      orgId,
      email: person("viewer").email!,
      role: "viewer",
      actor: owner,
      seatLimit: null,
    });
    if (!late.ok) throw new Error("invite failed");
    const lateInvitee = person("viewer");
    const blocked = await acceptInvite(db, {
      inviteId: late.value.id,
      user: {
        ...lateInvitee,
        emails: [late.value.email],
        email: late.value.email,
      },
      getSeatLimit: async () => 2,
    });
    expect(blocked).toEqual({ ok: false, error: "seat_limit" });
  });
});
