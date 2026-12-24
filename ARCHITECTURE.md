# Architecture

Idle is a fictional treasury automation company and a portfolio demo.
The public interactive demo (sample company: Meridian
Robotics) consumes live public rate data and simulates everything else —
nothing here moves real money, nothing is for sale, and new accounts are
closed (§5, ADR-15).

These decisions are locked. Changing one requires updating this file in the
same PR.

## 1. Money is integer cents (`bigint`), never floats

- Every monetary amount in the codebase is an integer number of cents,
  represented as `bigint`. No `number`, no floats, anywhere money flows.
- Rates and yields are **decimal strings** (e.g. `"4.33"`) end to end. They are
  parsed with [decimal.js](https://mikemcl.github.io/decimal.js/) **only at the
  edges** — inside `lib/rates` when ingesting API responses, and at the point
  where a rate is applied to a cent amount. Decimal values never leak into the
  ledger domain model.
- `lib/money` owns formatting and money arithmetic (allocation, rounding).
  Rounding policy is decided there, once, not at call sites.

## 2. Rate data is fetched server-side only

- FRED, Treasury FiscalData and TreasuryDirect are called exclusively from the server (React
  Server Components / route handlers) and responses are cached there.
- The browser **never** calls FRED or Treasury directly. `FRED_API_KEY` is a
  server-only env var (no `NEXT_PUBLIC_` prefix) and must never appear in a
  client bundle.
- Clients live in `lib/rates`, one module per publisher. Bill auctions are
  read from two official Treasury feeds (FiscalData and TreasuryDirect) and
  the newer result wins per term, because a feed can go stale while still
  answering 200.
- **A successful request is not freshness.** Every value has an age limit
  matched to its publication schedule (`lib/rates/freshness.ts`), judged by
  its own observation date. Only a bundle whose every value is within its
  limit may be called live, in `source` or in the UI.
- **No host cache is trusted with an expiry.** Static pages can be served
  long after `cacheLife`'s `expire`, so `/api/rates` renders per request (CDN
  cached for 15 minutes, no stale-while-revalidate) and `RatesProvider` uses
  it to replace a static page's numbers, dates and labels together.

## 3. App state

- **Server data** (rates, yields): React Server Components. The one client-side
  read is `RatesProvider` revalidating against our own `/api/rates` (§2).
- **Ledger simulation** (client-side, interactive): plain React state for
  local UI concerns, plus a small [Zustand](https://zustand.docs.pmnd.rs/)
  store for the shared simulation state.
- **No Redux.**

## 4. Customer ledgers persist in Postgres; the demo stays in memory

- One backend interface, two implementations, both running the same pure
  transfer state machine (`lib/ledger/transfers.ts`):
  - **Demo** (Meridian Robotics): the seeded in-memory store, persisted to
    localStorage. Simulated, labeled as such, and staying that way.
  - **Customers**: Neon Postgres via Drizzle (`lib/db`, `lib/ledger/postgres.ts`).
- The database repeats the domain invariants in DDL: cents are `BIGINT`
  columns (never numeric/float — §1 extends to disk), journal lines carry a
  positive-amount check, and `ledger_entries`/`ledger_lines`/`audit_events`/
  `transfer_events` are append-only via triggers. Balances are never stored,
  in any implementation — always derived from journal lines.
- Transfers are event-sourced: the `transfers` row is a projection; every
  transition is an immutable `transfer_events` row. The settlement date is
  stamped at initiation from the 2 PM ET cutoff and never recomputed.
- **Tenancy is structural.** Every customer-data row carries `org_id`,
  foreign keys are composite on `(org_id, …)`, and a query-layer backend is
  bound to exactly one organization at construction — cross-org reads are
  impossible by construction, not by review.
- **Membership lives in Postgres; identity lives in Clerk.** Organizations,
  members (owner / admin / viewer), and email invitations are rows in our
  database keyed by Clerk user ids (`lib/orgs`). Roles are enforced
  server-side at the ledger boundary — a viewer's backend is read-only by
  construction (`guardLedger`), never merely by hidden buttons — and every
  membership change appends an `org` audit event. Audit events record who,
  what, when, and from where (request IP · client) in the same append-only
  log as the books.
- `DATABASE_URL` is server-only; `lib/db` and `lib/ledger/server.ts` are
  poisoned with `server-only`. Migrations are checked in (`drizzle/`), and
  the ledger integration suite runs against a real Postgres in CI (a Neon
  branch per PR).

## 5. Billing is per organization; entitlements are enforced server-side

- Organizations are the billing entity. Each org has a plan (Starter is the
  free default — encoded as *no* `organization_billing` row; Growth is a
  Stripe test-mode subscription; Scale is operator-assigned). The plan catalog — tiers,
  display prices, entitlements, and pricing-page copy — is one client-safe
  module, `lib/billing/plans.ts`, so what the page says and what the
  server enforces cannot drift apart.
- **Only Stripe's signature-verified webhook writes subscription state.**
  `/api/webhooks/stripe` verifies
  every payload against the signing secret, applies state idempotently, and
  audits plan changes to the same append-only log as everything else.
- **Every entitlement is enforced where the action happens** — seat limits
  inside the invite transaction under the org row lock, the org cap in the
  create action, audit retention and export in the server components and the
  export route handler. UI affordances mirror gates; they are never the gate.
- **The demo is never gated.** The Meridian sandbox needs no account, no
  card, and no plan.
- **Nobody new can sign up or pay** (ADR-15). `/waitlist` and `/sign-up`
  redirect to the demo, no server action sends a Clerk invitation or opens
  Stripe Checkout, and Stripe stays in test mode. The final gate on new
  accounts is Clerk's own sign-up setting, which must be Restricted.
- Pricing copy is illustrative and distinguishes **live** (built) from **not
  built**.

## 6. Bank data is read-only, and tokens are ciphertext at rest

- Organizations connect real bank accounts through **Plaid** — balances and
  transactions only. There is no money movement and none is possible: Idle
  holds no credential that could initiate a payment, and the transfer
  workflow is demo-only (docs/compliance.md). `PLAID_ENV` stays `sandbox`,
  and the workspace labels the sandbox as such.
- **Plaid access tokens are stored only as AES-256-GCM ciphertext**
  (`lib/bank/crypto.ts`, keyed by `PLAID_TOKEN_ENC_KEY`). The plaintext
  exists in memory for the duration of a Plaid call and is never logged,
  returned, or audited; Plaid request errors are reduced to their
  `error_code` before logging because the raw objects embed the secret and
  the token. **Revocation is honored on every path**: the
  `USER_PERMISSION_REVOKED` webhook, dead-token API errors, and in-app
  disconnect all converge on wiping the ciphertext (a DDL check pairs
  `status = 'revoked'` with an empty token).
- The `plaid_*` tables are **cached external observations, not books**:
  Plaid is authoritative, so rows are overwritten on sync and balance
  snapshots carry a `balance_as_of` stamp. ADR-3 (balances are derived,
  never stored) governs ledger balances — a bank snapshot is an observed
  fact, like a rate. §1 still applies in full: every monetary column is
  BIGINT cents, converted exactly at the Plaid edge.
- Real balances feed the same analytics as the demo — the yield-lost
  counter and the ladder planner run `lib/analysis` unchanged on a daily
  series reconstructed from snapshot + posted transactions
  (`lib/bank/analytics.ts`). The planner on real balances is **planning
  only** (a Growth entitlement, gated server-side); execution has no
  footing and no code path.

## 7. Observability is platform-native; abuse brakes fail open

- **Errors**: `instrumentation.ts` (`onRequestError`) turns every unhandled
  server error into a structured `request_error` log line for Vercel
  Observability — no external error vendor, no DSN (ADR-14).
- **Logs**: `lib/observability` is the one way to log. Each event is a
  single JSON line, and every field passes a PII scrubber (sensitive key
  names, emails, JWTs, Stripe/Plaid tokens, connection strings, long digit
  runs). Call sites still log codes and ids, never payloads.
- **Rate limits**: every mutating entry point (bank/billing/org actions,
  both webhooks, the audit export) spends a named sliding-window budget in
  Upstash Redis — per user, per IP for webhooks. Unconfigured or unreachable
  Redis **fails open** with a log line: the brake's outage must not become
  the product's, and authorization never lives in the limiter.
- **Headers**: `next.config.ts` serves the CSP (static variant — nonces
  would force dynamic rendering, and the landing/demo stay static), HSTS,
  nosniff, frame denial, and a deny-all Permissions-Policy on every route.
- **Analytics**: Vercel Web Analytics, cookieless, with query strings
  stripped in `beforeSend` and a closed set of funnel events
  (`components/analytics.tsx`) that never carry user input, ids, or
  amounts. Uptime is a scheduled GitHub Actions probe of the public pages;
  CI audits production dependencies at severity ≥ high.

## Directory map

| Path          | Contents                                                  |
| ------------- | --------------------------------------------------------- |
| `lib/money`   | Money math — integer cents as `bigint`                    |
| `lib/rates`   | FRED / Treasury clients (server-only), freshness policy   |
| `lib/ledger`  | Domain model: accounts, positions, demo + Postgres ledger |
| `lib/db`      | Drizzle schema and client for Neon Postgres (server-only) |
| `lib/billing` | Plan catalog, entitlements, Stripe (client-safe + server) |
| `lib/bank`    | Read-only bank connections: Plaid, token crypto, analytics |
| `lib/observability` | Structured logs, PII scrubbing, rate limiting       |
| `drizzle`     | Checked-in SQL migrations (generated + custom triggers)   |
| `app`         | Next.js App Router routes                                 |
| `components`  | Shared React components (`components/ui` = shadcn/ui)     |
