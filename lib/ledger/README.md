# lib/ledger

The simulated internal state of **Meridian Robotics** — the fictional
seed-stage startup ($14M raised) the demo dashboards. Nothing in this module
moves real money; it is a simulation over live public rate data. Everything
is client-safe, and pure except the Zustand store; rate types come from
`lib/rates/types`, never the server-only `lib/rates` index.

| File           | Contents                                                              |
| -------------- | --------------------------------------------------------------------- |
| `types.ts`     | Domain value objects: accounts, journal, audit, transfers, positions  |
| `accounts.ts`  | Chart of accounts; `deriveBalances` — balances are never stored       |
| `journal.ts`   | Balanced-by-construction journal entries (throws on violation)        |
| `audit.ts`     | Append-only audit log with dense sequence numbers                     |
| `transfers.ts` | Pure state machine: draft → … → settled, 2 PM ET cutoff, typed errors |
| `tbills.ts`    | Positions priced/accreted from live auction rates (actual/360)        |
| `seed.ts`      | Deterministic ~6-month history generator (payroll, vendors, sweeps)   |
| `calendar.ts`  | ISO-date arithmetic + ET wall-clock helpers                           |
| `store.ts`     | Zustand store, bigint-safe localStorage persistence, `resetDemo`      |

Invariants the tests enforce:

- **The ledger always balances.** `journalEntry` refuses unbalanced input, and
  a property test checks Σdebits = Σcredits over arbitrary seeds.
- **Balances are derived**, never written — `deriveBalances` folds the journal.
- **The state machine rejects illegal transitions** with typed errors, and a
  sweep initiated at/after 2 PM ET settles the next business day, recording
  both `initiatedAt` and `expectedSettlementDate`.
- **Live data layers onto the simulation** only through T-bill quotes and the
  money-market rate passed into `generateSeedData` / `purchaseTBill`.

See [ARCHITECTURE.md](../../ARCHITECTURE.md) for the locked decisions.
