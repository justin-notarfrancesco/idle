# lib/money

Money math. All monetary amounts are **integer cents as `bigint`** — never
floats, never `number`. Rounding policy lives here, once, not at call sites
(default: half-even).

| File        | Contents                                                                 |
| ----------- | ------------------------------------------------------------------------ |
| `money.ts`  | `Money` type, string parsing, add/subtract/multiply, allocate/split      |
| `format.ts` | Locale-aware display, compact (`$14.2M`), accounting negatives           |
| `yield.ts`  | T-bill bond-equivalent yield, simple interest accrual, APY↔APR           |
| `dates.ts`  | Fed-holiday business days (2025–2027), ET same-day-cutoff settlement     |

Rates and yields are decimal strings end to end; decimal.js is used only
inside `yield.ts`, at the edge. By the time a value reaches the rest of this
module it must be integer cents.

See [ARCHITECTURE.md](../../ARCHITECTURE.md) for the full policy.
