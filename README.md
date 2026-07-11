# Idle

**Live demo: <https://idle-woad.vercel.app>** — no sign-up, no API keys, nothing real moves.

I spent five years building financial UI at JPMorgan Chase, where the money
was real and the tooling had decades of institutional weight behind it. Idle
is what I think the other end of the market deserves: the treasury dashboard
a startup CFO should have for the cash sitting in checking — live Treasury
bill rates, a ladder builder, maker-checker transfer controls, and an audit
trail — built end to end by one person to show what that takes. The company
is fictional and the ledger is simulated, but every rate is real and every
cent is accounted for.

## What's real vs. what's simulated

| Real                                                                                     | Simulated                                                                                         |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| SOFR and the effective fed funds rate, from [FRED](https://fred.stlouisfed.org)          | Meridian Robotics, the startup, and everyone who works there                                        |
| T-bill auction results (discount + investment rates, by CUSIP), from Treasury FiscalData | The double-entry ledger: ~6 months of deterministic history, seeded and stored in your browser      |
| The daily par yield curve, from treasury.gov                                             | Transfers and settlement — a state machine with a 2 PM ET cutoff, dual approval, and banking days   |
| All the math: bond-equivalent yield, accrual, allocation, day-count conventions          | The "bank connection": a simulated network layer (add `?chaos=1` for a 20% failure rate)            |
| The yield-lost figures — the real opportunity cost at today's rates                      | The demo clock: advance time to watch transfers settle and bills mature                             |

Nothing leaves your machine: no real accounts exist, and the ledger lives in
`localStorage`.

## The engineering tour

### Money is integer cents in `bigint` — floats never enter

Every amount in the codebase is an integer count of cents held in a `bigint`
([`lib/money`](lib/money)). Construction is from decimal strings or cents
only; any operation that could produce a fraction takes an explicit rounding
mode (banker's rounding by default), so rounding policy is decided once, not
at call sites. The interesting primitive is `allocate`, which splits an
amount by weights using the largest-remainder method — the parts **always**
sum to the input:

```ts
allocate(money(10000n), [1, 1, 1]);
// → [$33.34, $33.33, $33.33] — never a lost cent
```

That's the function the T-bill ladder builder rides on: slice $500,000 across
six maturities by percent weights and the rungs reconcile to the input to the
cent, no matter how the sliders land. Property-based tests (fast-check) hold
the invariant, and CI enforces 100% branch coverage on `lib/money` and
`lib/analysis`.

Rates are decimal **strings** (`"4.33"`) end to end, parsed with decimal.js
only at the edges. A `Decimal` never touches the ledger.

### The yield math is the Treasury's, not an approximation

A T-bill's published discount rate understates what you actually earn (it's
computed actual/360 on face value). To compare bills to deposit products,
Idle converts to bond-equivalent yield exactly as 31 CFR 356 appendix B
specifies ([`lib/money/yield.ts`](lib/money/yield.ts)):

```
BEY = (y × d) / (360 − d × t)        for bills ≤ 26 weeks
```

where `d` is the discount rate, `t` days to maturity, and `y` 365 (or 366
when a leap day intervenes). For 52-week bills, simple annualization can't be
compared to semiannual-coupon bonds, so the yield solves the appendix-B
compounding quadratic instead. Golden tests pin both paths to published
auction results.

### Transfers are a pure state machine

Every transition ([`lib/ledger/transfers.ts`](lib/ledger/transfers.ts)) is a
pure function: `(transfer, context, facts) → new transfer + journal entries +
audit events`, or a typed error. The store applies outcomes; nothing else
writes.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_approval: submit
    pending_approval --> approved: approve
    pending_approval --> rejected: reject
    approved --> processing: initiate (balance check, 2 PM ET cutoff)
    processing --> settled: settle (posts the journal entry)
    processing --> failed: fail
    settled --> [*]
    rejected --> [*]
    failed --> [*]
```

Two controls live in the machine itself, where no UI can bypass them:
transfers above $100,000 require a second approver (the submitter can't
approve their own), and settlement can't happen before the settlement date
the cutoff rule stamped at initiation. The simulated network commits a
mutation **only after the request succeeds** — rollback is the absence of a
commit, never a compensating write, which is what keeps the books balanced
under chaos mode.

Balances, for the same reason, are never stored: they're folded from the
journal on every render. A balance that can't drift from its entries is a
balance you don't have to reconcile.

### Caching under other people's rate limits

FRED and Treasury are free public APIs, so Idle is engineered to hit them as
little as possible ([`lib/rates`](lib/rates)):

- **Server-only.** The browser never calls FRED or Treasury; `FRED_API_KEY`
  never ships in a client bundle.
- **One cache for everything.** `getRatesBundle()` is a Next.js Cache
  Component (`"use cache"`) with stale-while-revalidate semantics: served
  from cache, refreshed in the background at most every 6 hours. Upstream
  traffic can't exceed that cadence no matter how much traffic the app takes.
- **Degrade per value, never crash.** Every upstream call falls back
  independently to a checked-in snapshot; the bundle reports `live`,
  `mixed`, or `snapshot`, and the UI shows a banner plus per-figure "as of"
  dates instead of pretending.

## Running locally — zero API keys

```bash
pnpm install
pnpm dev
```

That's it. With no `FRED_API_KEY`, FRED figures serve from the checked-in
snapshot (`lib/rates/snapshot.json`) and Treasury data — which needs no key —
comes in live; the banner tells you which is which. For fully live FRED data,
get a [free key](https://fred.stlouisfed.org/docs/api/api_key.html) and put
`FRED_API_KEY=...` in `.env.local`.

| Command          | What it does                            |
| ---------------- | --------------------------------------- |
| `pnpm dev`       | Dev server                              |
| `pnpm build`     | Production build                        |
| `pnpm typecheck` | `tsc --noEmit`                          |
| `pnpm lint`      | ESLint                                  |
| `pnpm test`      | Vitest unit tests (with coverage gates) |
| `pnpm test:e2e`  | Playwright e2e (needs a build)          |

## Stack & further reading

Next.js App Router (Cache Components) · TypeScript strict · Tailwind +
shadcn/ui · Zustand · Vitest + fast-check · Playwright · GitHub Actions ·
Vercel.

- [ARCHITECTURE.md](ARCHITECTURE.md) — the locked decisions
- [docs/decisions.md](docs/decisions.md) — ADRs: the why behind each one
- [docs/qa.md](docs/qa.md) — the manual QA record
- Directory READMEs in [`lib/money`](lib/money), [`lib/rates`](lib/rates),
  [`lib/ledger`](lib/ledger), [`lib/analysis`](lib/analysis)

## License & disclaimer

MIT. Idle is a portfolio demo, not a financial product; nothing in it is
investment advice. Not affiliated with or endorsed by any institution
mentioned — including FRED, the U.S. Treasury, or JPMorgan Chase.
