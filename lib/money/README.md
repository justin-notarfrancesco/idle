# lib/money

Money math. All monetary amounts are **integer cents as `bigint`** — never
floats, never `number`. Formatting, allocation/rounding, and arithmetic helpers
live here. Rates and yields (decimal strings) are handled in `lib/rates` with
decimal.js at the edges; by the time a value reaches this module it must be
integer cents.

See [ARCHITECTURE.md](../../ARCHITECTURE.md) for the full policy.
