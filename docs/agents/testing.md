# Testing guide

Four suites, each with a distinct job. CI runs all of them
(`.github/workflows/ci.yml`).

| Suite | Command | Needs | What it proves |
| --- | --- | --- | --- |
| Unit (Vitest) | `pnpm test` | nothing | Domain logic + **coverage gates** |
| DB integration | `pnpm test:db` | `TEST_DATABASE_URL` | Postgres backends against a real database |
| e2e (Playwright) | `pnpm test:e2e` | a build (CI) or dev server (local) | Full user journeys, copy, a11y behaviors |
| Static | `pnpm typecheck` + `pnpm lint` | nothing | Types + ESLint (flat config) |

Run before claiming any change done: `pnpm typecheck && pnpm lint && pnpm test`.
Add `pnpm test:e2e` when you touched routes, components, or copy.

## Unit tests (`pnpm test`)

- Vitest, node environment, colocated `*.test.ts` next to sources in
  `lib/`, `app/`, `components/`.
- Runs **with coverage and hard thresholds** (`vitest.config.ts`):
  - `lib/money`, `lib/analysis`: **100%** statements/branches/functions/lines.
  - `lib/rates`, `lib/ledger`, `lib/orgs`, `lib/billing`, `lib/bank`,
    `lib/observability`: 95/90/85/95.
  - Adding uncovered code to these directories fails CI. Write the tests
    with the code, not after.
- Property-based tests use **fast-check** (money allocation, ledger
  balancing over arbitrary seeds). Golden tests pin yield math to published
  auction results — don't "fix" a golden value without a cited source.
- Watch mode: `pnpm test:watch`. Single file:
  `pnpm vitest run --no-coverage lib/money/money.test.ts`.

### What's deliberately excluded from unit coverage

Read the comments in `vitest.config.ts` before "improving" coverage:
`lib/rates/index.ts` (the `"use cache"` wrapper only runs inside Next.js),
all `server.ts`/`actions.ts`/`index.ts` server-only wrappers, the Stripe/
Plaid clients, `lib/observability/redis.ts`, and the database-backed
services — those are covered by the integration suite or by e2e instead.
Don't mock a database to unit-test `postgres.ts`; that's what `test:db`
is for (ADR-10: a mocked database would verify nothing).

## DB integration tests (`pnpm test:db`)

- Runs exactly four files, serially, with long timeouts:
  `lib/ledger/postgres.test.ts`, `lib/orgs/service.test.ts`,
  `lib/billing/service.test.ts`, `lib/bank/service.test.ts`.
- Needs `TEST_DATABASE_URL` — **deliberately a different variable from
  `DATABASE_URL`** so the suite can never hit the app database. Any scratch
  Postgres works:
  `TEST_DATABASE_URL=postgres://localhost:5432/idle_test pnpm test:db`
- The suite applies the checked-in migrations itself in `beforeAll`.
- In CI this runs only on pull requests, against a **Neon branch created
  per PR** (`ci/pr-<n>`); it self-skips with a notice if the
  `NEON_API_KEY`/`NEON_PROJECT_ID` repo secrets are absent — a skip is not
  a pass, so check the job log if you touched persistent code.
  `neon-branch-cleanup.yml` deletes the branch afterwards.

## e2e tests (`pnpm test:e2e`)

- Playwright, Chromium only, `e2e/*.spec.ts`, baseURL `localhost:3000`.
- **Local**: reuses a running dev server, or starts `pnpm dev` itself.
- **CI**: `pnpm build` first, then serves the production bundle
  (`pnpm start`). Differences between dev and prod rendering matter here
  (static shells, caching) — if a spec passes locally and fails in CI,
  suspect that difference first.
- CI provides Clerk **development-instance** keys; without them Clerk's
  keyless mode strips query params on cold loads and breaks the `/share`
  URL specs.
- Spec inventory: `landing`, `smoke`, `company`, `transfers`, `activity`,
  `auth`, `fiction`, `pricing`, `legal`, `security-headers`, `hardening`, `debug`.
- **Many specs assert exact user-visible copy.** Changing copy without
  updating the pinned assertion is the most common avoidable CI failure:
  `grep -rn "some words you changed" e2e/`.
- The demo specs rely on the **deterministic seed** (`lib/ledger/seed.ts`)
  — changing seed data changes balances/counts that specs assert.
- Chaos/rollback behavior is tested via `?chaos=1`; corrupted-storage
  recovery is tested by literally writing garbage into the localStorage key.

## CI at a glance (`.github/workflows/ci.yml`)

1. **checks** — pnpm 10 / Node 24: `typecheck` → `lint` → `test`.
2. **audit** — `pnpm audit --prod --audit-level high` (lockfile only).
3. **ledger-db** — PR-only, Neon branch per PR, `pnpm test:db` (self-skips
   without secrets).
4. **e2e** — build + Playwright with Clerk dev keys.

Plus `uptime.yml`: every 15 minutes probes production public pages for a
200 + content marker.

## Manual QA

[docs/qa.md](../qa.md) is the dated manual-QA record, organized by surface,
with pointers to the automated spec that covers each item. When you ship a
user-facing surface, add dated entries there; when a checklist item is
blocked on missing env (Stripe/Plaid/Upstash), it says so.
