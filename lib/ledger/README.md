# lib/ledger

Domain model for the simulated treasury ledger: accounts, positions,
transactions, and the allocation simulation. Pure TypeScript — no React, no
I/O. Amounts are integer cents (`bigint`) via `lib/money`.

Nothing in this module moves real money; it is a simulation over live public
rate data.
