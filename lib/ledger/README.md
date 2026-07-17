# lib/ledger

Idle's ledger domain: the pure double-entry model, the transfer state
machine, and one backend interface with two implementations —

- the **demo** ledger of **Meridian Robotics**, the sample company the public
  demo dashboards: seeded, in-memory (Zustand + localStorage), simulated —
  nothing in it moves real money; and
- the **persistent** ledger for signed-in customers: Neon Postgres via
  Drizzle (`postgres.ts`, schema in [`lib/db`](../db)), tenant-scoped to one
  organization by construction.

Both run the same pure transition functions; only where facts live differs.
`index.ts` is client-safe (rate types come from `lib/rates/types`, never the
server-only `lib/rates` index); server code reaches the persistent ledger
through `server.ts`.

| File           | Contents                                                              |
| -------------- | --------------------------------------------------------------------- |
| `types.ts`     | Domain value objects: accounts, journal, audit, transfers, positions  |
| `accounts.ts`  | Chart of accounts; `deriveBalances` — balances are never stored       |
| `journal.ts`   | Balanced-by-construction journal entries (throws on violation)        |
| `audit.ts`     | Append-only audit log with dense sequence numbers                     |
| `transfers.ts` | Pure state machine: draft → … → settled, 2 PM ET cutoff, typed errors |
| `tbills.ts`    | Positions priced/accreted from live auction rates (actual/360)        |
| `seed.ts`      | Deterministic ~6-month history generator (payroll, vendors, sweeps)   |
| `catchup.ts`   | Extends a stale seeded journal through today with the same activity   |
| `calendar.ts`  | ISO-date arithmetic + ET wall-clock helpers                           |
| `store.ts`     | Zustand store, bigint-safe localStorage persistence, `resetDemo`      |
| `backend.ts`   | The shared `LedgerBackend` interface + the demo adapter               |
| `postgres.ts`  | Persistent implementation: org-locked transactions, BIGINT cents      |
| `server.ts`    | Server-only entry binding `DATABASE_URL` (`getLedgerForOrg`)          |

Invariants the tests enforce:

- **The ledger always balances.** `journalEntry` refuses unbalanced input, and
  a property test checks Σdebits = Σcredits over arbitrary seeds.
- **Balances are derived**, never written — `deriveBalances` folds the journal.
- **The state machine rejects illegal transitions** with typed errors, and a
  sweep initiated at/after 2 PM ET settles the next business day, recording
  both `initiatedAt` and `expectedSettlementDate`.
- **Live data layers onto the simulation** only through T-bill quotes and the
  money-market rate passed into `generateSeedData` / `purchaseTBill`.
- **History is never rewritten.** The demo seeds once; a returning visitor's
  missed days are appended by `generateCatchUpData` (same recurring activity,
  cadences derived from the journal itself), never regenerated — the user's
  own transfers survive. Catch-up is deterministic per window, idempotent
  across same-day reloads, and may not overdraw an internal account: an
  unaffordable outflow first sweeps from the money market, then is skipped.
- **The persistent ledger cannot read across tenants** — a backend is bound
  to one org id at construction, and the integration suite
  (`postgres.test.ts`, run against a real Postgres — a Neon branch per PR in
  CI, `TEST_DATABASE_URL=… pnpm test:db` locally) proves two orgs stay
  mutually invisible, that posted history is append-only at the database
  level, and that every state-machine guarantee above survives persistence.
- **The audit trail answers who, what, when, and from where.** Persistent
  audit events additionally carry a `source` (request IP · client) and an
  `org` kind for membership events; roles are enforced at the same boundary —
  a viewer's backend is wrapped by `guardLedger` (`lib/orgs`) and cannot
  initiate transfers.

See [ARCHITECTURE.md](../../ARCHITECTURE.md) for the locked decisions.
