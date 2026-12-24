# Idle

**Treasury automation for startups.** Cash sitting in a startup checking
account earns roughly nothing while 13-week Treasury bills pay real yield —
at today's rates, $2M of idle cash forgoes tens of thousands of dollars a
year. Idle quantifies that number live and is building the tooling to act on
it: T-bill ladders, maker-checker transfer controls, and an audit trail,
designed for the startup CFO rather than a bank's treasury desk.

**Try the interactive demo: <https://idle-woad.vercel.app>** — no sign-up, no
API keys. The demo runs on a sample company (Meridian Robotics) with a
simulated ledger, priced from real market rates. Nothing in it moves real
money.

To join the early-access waitlist, sign up at
[/waitlist](https://idle-woad.vercel.app/waitlist) — or email
[justin@notar.nyc](mailto:justin@notar.nyc?subject=Idle%20early%20access).

## Product status

Honest accounting of what's live versus what's in development:

**Live today**

- The interactive demo: live SOFR, fed funds, T-bill auction, and yield-curve
  data; a deterministic sample ledger; the full transfer state machine with
  dual approval and settlement; the T-bill ladder builder; yield-lost
  analytics on any balance you type.
- All of the money math — it's the same code real balances will run on.
- User accounts and the early-access waitlist (Clerk).
- Organizations: create one, invite teammates by email, owner / admin /
  viewer roles (viewers are read-only), and an append-only, CSV-exportable
  audit log — who did what, when, from where. Each organization's ledger
  persists in Postgres, tenant-scoped by construction.
- Read-only bank connections via Plaid: balances and transactions only, no
  money movement possible. The yield-lost counter and ladder planner run
  against your actual cash; access tokens are encrypted at rest and
  revocation is honored on every path. Runs against Plaid's sandbox
  (labeled in-product) until counsel confirms the privacy footing for
  production bank data.

**In development** (not live — the demo simulates these)

- Real money movement, which requires a licensed partner and will not ship
  before that footing exists.

## What's real vs. what's simulated in the demo

| Real                                                                                     | Simulated                                                                                         |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| SOFR and the effective fed funds rate, from [FRED](https://fred.stlouisfed.org)          | Meridian Robotics, the sample company, and everyone who works there                                 |
| T-bill auction results (discount + investment rates, by CUSIP), from Treasury FiscalData and TreasuryDirect | The double-entry ledger: ~6 months of deterministic history, seeded and stored in your browser      |
| The daily par yield curve, from treasury.gov                                             | Transfers and settlement — a state machine with a 2 PM ET cutoff, dual approval, and banking days   |
| All the math: bond-equivalent yield, accrual, allocation, day-count conventions          | The "bank connection": a simulated network layer (add `?chaos=1` for a 20% failure rate)            |
| The yield-lost figures — the real opportunity cost at today's rates                      | The demo clock: advance time to watch transfers settle and bills mature                             |

Nothing leaves your machine: no real accounts exist, and the demo ledger
lives in `localStorage`.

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
  independently to a checked-in snapshot. Every value also has an age limit
  matched to how often it is published, so data is only called live when it
  is current, and the UI shows "as of" dates and marks what is out of date.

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

Every other integration degrades the same way: absent Clerk/Stripe/Plaid
keys the corresponding surface says it isn't configured, and absent Upstash
Redis credentials (`UPSTASH_REDIS_REST_URL`/`_TOKEN`, or the Vercel
Marketplace's `KV_REST_API_URL`/`_TOKEN`) rate limiting fails open — the
demo needs none of them.

| Command          | What it does                            |
| ---------------- | --------------------------------------- |
| `pnpm dev`       | Dev server                              |
| `pnpm build`     | Production build                        |
| `pnpm typecheck` | `tsc --noEmit`                          |
| `pnpm lint`      | ESLint                                  |
| `pnpm test`      | Vitest unit tests (with coverage gates) |
| `pnpm test:e2e`  | Playwright e2e (needs a build)          |
| `pnpm test:db`   | Ledger integration tests against a real Postgres (`TEST_DATABASE_URL`) |
| `pnpm db:migrate` | Apply checked-in migrations to `DATABASE_URL` |

## Stack & further reading

Next.js App Router (Cache Components) · TypeScript strict · Tailwind +
shadcn/ui · Zustand · Neon Postgres + Drizzle (customer ledger persistence;
the demo ledger stays seeded in-browser) · Vitest + fast-check · Playwright ·
GitHub Actions · Vercel.

- [ARCHITECTURE.md](ARCHITECTURE.md) — the locked decisions
- [docs/decisions.md](docs/decisions.md) — ADRs: the why behind each one
- [docs/qa.md](docs/qa.md) — the manual QA record
- Directory READMEs in [`lib/money`](lib/money), [`lib/rates`](lib/rates),
  [`lib/ledger`](lib/ledger), [`lib/analysis`](lib/analysis)

## License & disclaimer

MIT. The demo simulates all money movement — Idle does not yet hold, move,
or invest customer funds, and nothing in this repository or the demo is
investment advice. Not affiliated with or endorsed by any institution
mentioned — including FRED and the U.S. Treasury, whose public data it
consumes.
