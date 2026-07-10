# lib/analysis

The opportunity-cost engine — the number the product exists to show. Given
the ledger's daily Operating Checking balances and the live rates bundle, it
computes the yield that cash forwent by not being in 13-week T-bills:

- `thirteenWeekBillYield` — bond-equivalent yield from the latest 13-week
  auction's discount rate (`bondEquivalentYield` in lib/money/yield), over the
  bill's actual issue→maturity day count, with Treasury's 366-day-year leap
  rule.
- `yieldLost` — simple-interest spread over an inclusive date window
  (month-to-date, trailing year) on summed cent-days, one half-even rounding
  per interest leg.
- `accrualOverMs` — the live-ticker primitive: yield lost on a static balance
  as a pure function of elapsed milliseconds, so the dashboard counter can
  recompute from total elapsed time every frame and never drift.
- `annualizedYieldLost` — one year on a static balance, for the share widget
  and the OG image.
- `dailyAccountBalances` — dense end-of-day balance series for one account,
  derived from the journal.

Every assumption (what counts as idle, the 0.01% checking baseline,
actual/365 simple interest, zero for pre-history days) is documented in
`opportunity-cost.ts` and mirrored in the dashboard's "how is this
calculated?" popover. Golden-value tests pin each formula to hand-computed
numbers; coverage is held at 100% like lib/money.

Client-safe: pure math, no server-only imports.
