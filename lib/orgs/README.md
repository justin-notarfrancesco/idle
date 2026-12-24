# lib/orgs

Multi-tenancy for signed-in workspaces: organizations, membership, roles,
invitations, and the request context that turns actions into audit-log facts
(who did what, when, **from where**).

Identity lives in Clerk; membership lives here, in Postgres — the
`organization_members` and `organization_invites` tables (`lib/db`), keyed by
Clerk user ids. Invitations are recorded rows: a signed-in user whose verified
address matches a pending row can accept in-app.

No action sends new invitations. Idle is a fictional company that takes no new
accounts, and a Clerk invitation would let someone create one (ADR-15).
`createInvite` stays in `service.ts` for its integration tests; invitations
that already exist can be accepted, declined or revoked.

| File         | Contents                                                             |
| ------------ | -------------------------------------------------------------------- |
| `roles.ts`   | The role model: owner / admin / viewer, `can(role, permission)`      |
| `source.ts`  | Request origin → `"203.0.113.9 · Chrome on macOS"` (pure parsing)    |
| `guard.ts`   | `guardLedger` — viewers get typed `forbidden` errors from mutations  |
| `service.ts` | Env-free membership service (takes `Db`); every mutation is audited  |
| `server.ts`  | Server-only context: active-org cookie, identity, guarded ledger     |
| `actions.ts` | Server actions — re-authenticate, re-check `can()`, then call in     |
| `index.ts`   | Client-safe entry (roles, source, guard only)                        |

Invariants the tests enforce:

- **Viewers can't move money.** `can("viewer", "initiate_transfers")` is
  false, and `guardLedger` makes it structural: a viewer's backend returns
  `{ code: "forbidden" }` from every mutation without reaching the database
  (`guard.test.ts`, plus the full-stack proof in `service.test.ts`).
- **An org always has an owner.** Demoting or removing the last owner is
  refused (`last_owner`).
- **Invitations only move forward.** pending → accepted/declined/revoked,
  one pending offer per address per org (partial unique index), acceptance
  requires holding the invited address, and accepting never demotes an
  existing member.
- **Everything lands in the audit log.** Creation is event zero; every
  invite, response, role change, and removal appends an `org` event —
  actor, timestamp, and request origin included — under the same org row
  lock the ledger uses, so sequence numbers stay dense.

The service suite runs against a real Postgres alongside the ledger's
(`TEST_DATABASE_URL=… pnpm test:db`; a Neon branch per PR in CI).
