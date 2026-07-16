# lib/db

Drizzle schema and client for Idle's persistent ledger on Neon Postgres.
Only the persistent implementation in `lib/ledger/postgres.ts` should query
these tables — everything else goes through the `LedgerBackend` interface.

| File        | Contents                                                        |
| ----------- | --------------------------------------------------------------- |
| `schema.ts` | Tables: organizations, members, accounts, journal, transfers, … |
| `client.ts` | `createDb(connectionString)` — no env access, tests use it too  |
| `index.ts`  | Server-only entry: `getDb()` bound to `DATABASE_URL`            |

The schema restates the domain invariants in DDL (see ARCHITECTURE.md §4):
cents are `BIGINT`, posted history is append-only via triggers, every
customer-data row carries `org_id`, and foreign keys are composite on
`(org_id, …)` so rows cannot reference another tenant's data.

Migrations live in [`drizzle/`](../../drizzle) and are checked in:

```sh
pnpm db:generate   # schema.ts → new SQL migration (no database needed)
pnpm db:migrate    # apply checked-in migrations to DATABASE_URL
```

`drizzle/0001_append-only-triggers.sql` is a hand-written custom migration —
`drizzle-kit generate --custom` — because triggers aren't expressible in the
schema DSL.
