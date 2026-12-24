# Codebase map

Fast lookup for "where does X live." Verified 2026-07-19.

## Top level

| Path | What it is |
| --- | --- |
| `app/` | Next.js App Router routes (see route table below) |
| `components/` | Shared React components; `components/ui/` = shadcn/ui base |
| `lib/` | All domain logic, by module (see module map below) |
| `drizzle/` | Checked-in SQL migrations (generated + hand-written triggers) |
| `e2e/` | Playwright specs (run against a real build in CI) |
| `docs/` | Human/agent docs: ADRs, compliance, QA record, pitch, launch |
| `proxy.ts` | Route-level Clerk middleware (Next 16's `middleware.ts` successor) |
| `instrumentation.ts` | `onRequestError` → structured error logs (ADR-14) |
| `next.config.ts` | Cache Components on; CSP + all security headers |
| `vitest.config.ts` | Unit-test config **and the coverage gates** (read the comments) |
| `playwright.config.ts` | e2e config; CI serves the prod build, local reuses dev server |
| `.github/workflows/` | `ci.yml` (4 jobs), `uptime.yml` (15-min prod probe), `neon-branch-cleanup.yml` |
| `.agents/skills/` | Vendored Clerk skill packs (tracked in `skills-lock.json`) |
| `design/` | Logo concept files |
| `public/` | Static assets, favicons, dashboard screenshots |

## Route table

Two parallel app surfaces exist — don't confuse them:

- **`app/(app)/…`** (route group, no URL segment) = the **public Meridian
  demo**. No auth, ledger seeded in localStorage, simulated transfers.
- **`app/app/…`** (literal `/app` path) = the **authenticated
  workspace**, for accounts that already exist. Clerk-gated, Postgres ledger,
  orgs, test-mode billing, sandbox bank data.

| URL | File | Access | Notes |
| --- | --- | --- | --- |
| `/` | `app/page.tsx` | public | Landing page; static; sells the problem |
| `/dashboard` | `app/(app)/dashboard/page.tsx` | public | Demo dashboard (Meridian) |
| `/transfers` | `app/(app)/transfers/page.tsx` | public | Demo transfer queue + state machine UI |
| `/treasury` | `app/(app)/treasury/page.tsx` | public | Demo rate environment + ladder builder |
| `/activity` | `app/(app)/activity/page.tsx` | public | Demo audit trail (virtualized) |
| `/app` | `app/app/page.tsx` | **auth** | Workspace overview; `auth.protect()` in `app/app/layout.tsx` |
| `/app/treasury` | `app/app/treasury/page.tsx` | auth | Real-balance analytics + planner (Growth-gated planning) |
| `/app/transfers` | `app/app/transfers/page.tsx` | auth | Persistent-ledger transfers |
| `/app/activity` | `app/app/activity/page.tsx` | auth | Org audit log (retention/export are plan-gated) |
| `/app/organization` | `app/app/organization/page.tsx` | auth | Org settings, members, pending invites, plan (nothing can be bought) |
| `/about` | `app/about/page.tsx` | public | That Idle is fictional, the idea, what's real, who made it |
| `/pricing` | `app/pricing/page.tsx` | public | Illustrative; renders from `lib/billing/plans.ts` — never hardcode plan copy |
| `/docs` | `app/docs/page.tsx` | public | Public "how it's built" docs (repo is private) — hardcoded TSX, does **not** render `docs/*.md` |
| `/disclosures` | `app/disclosures/page.tsx` | public | Product status + required disclosures |
| `/legal/terms`, `/legal/privacy` | `app/legal/*/page.tsx` | public | Carry the fictional-company notice; not reviewed by a lawyer |
| `/share` | `app/share/page.tsx` | public | Shareable yield-lost card; **encodes cash amounts in query params** (why analytics strips query strings) |
| `/waitlist`, `/sign-up` | `next.config.ts` `redirects()` | public | Redirect to `/dashboard`; new accounts are closed (ADR-15) |
| `/sign-in` | `app/sign-in/[[...sign-in]]/page.tsx` | public | Branded Clerk page, sign-in only |
| `/debug` | `app/debug/page.tsx` | ⚠️ public | Live, unlinked, unauthenticated — known issue, slated for gating/removal |
| `/api/rates` | `app/api/rates/route.ts` | public | Serves the cached rates bundle, age-checked per request — must never be prerendered |
| `/api/og` | `app/api/og/route.tsx` | public | OG image generation |
| `/api/orgs/[orgId]/audit/export` | `.../export/route.ts` | auth | CSV export; plan-gated + rate-limited |
| `/api/webhooks/stripe` | `app/api/webhooks/stripe/route.ts` | signature | **Only writer of subscription state** |
| `/api/webhooks/plaid` | `app/api/webhooks/plaid/route.ts` | signature | Bank item lifecycle (incl. revocation) |

Also: `app/layout.tsx` (root layout, metadata, ClerkProvider),
`app/manifest.ts`, `app/globals.css` (Tailwind v4 — CSS-based config, no
`tailwind.config` file).

## lib module map

Dependency direction: `money` ← `rates`/`analysis` ← `ledger` ← `orgs` /
`billing` / `bank`; `db` under all persistent ones; `observability` used by
server entry points. Per-module READMEs have file-by-file tables; highlights:

| Module | Owns | Key files |
| --- | --- | --- |
| `lib/money` | bigint-cent arithmetic, formatting, T-bill yield math (31 CFR 356), banking-day calendar | `money.ts` (`allocate`!), `yield.ts`, `dates.ts`, `format.ts` |
| `lib/rates` | Server-only FRED/Treasury clients, zod schemas, snapshot fallback, the one `"use cache"` bundle, age limits | `index.ts` (cache), `fred.ts`, `treasury.ts`, `bundle.ts`, `freshness.ts`, `snapshot.json` |
| `lib/analysis` | Opportunity-cost math (the headline number), daily balance series, ladder math | `opportunity-cost.ts`, `balances.ts`, `ladder.ts` |
| `lib/ledger` | Double-entry domain: accounts, journal, audit, **pure transfer state machine**, demo store + Postgres backend | `transfers.ts`, `backend.ts` (interface), `store.ts` (demo/Zustand), `postgres.ts`, `server.ts`, `seed.ts` |
| `lib/db` | Drizzle schema + client. Only `lib/ledger/postgres.ts` and `lib/orgs`/`lib/billing`/`lib/bank` services may query it | `schema.ts`, `client.ts` (env-free), `index.ts` (server-only) |
| `lib/orgs` | Membership, roles (`can()`), viewer guard, invites, audit context (who/when/from-where) | `roles.ts`, `guard.ts`, `service.ts` (env-free), `server.ts`, `actions.ts` |
| `lib/billing` | Plan catalog + entitlements, Stripe client, webhook state application | `plans.ts` (client-safe, the single source of plan truth), `service.ts`, `webhook.ts`, `actions.ts` |
| `lib/bank` | Plaid read-only: token AES-256-GCM crypto, sync, lifecycle/revocation, balance→analytics bridge | `crypto.ts`, `plaid.ts`, `service.ts`, `webhook.ts`, `analytics.ts`, `actions.ts` |
| `lib/observability` | `logEvent` structured logging, PII scrubber, fail-open rate limiting | `logger.ts`, `scrub.ts`, `rate-limit.ts`, `redis.ts` |

Convention repeated across modules: `service.ts` = env-free database logic
(integration-tested), `server.ts` = server-only env-bound entry,
`actions.ts` = server actions (re-authenticate, re-check `can()`, then call
in), `index.ts` = client-safe exports only.

## Components inventory (selected)

- **Demo workhorses**: `dashboard.tsx`, `transfers-view.tsx`,
  `transfer-sheet.tsx`, `transfer-detail.tsx`, `tbill-ladder.tsx`,
  `ladder-planner.tsx`, `activity-view.tsx`, `cash-chart.tsx`,
  `yield-lost-counter.tsx`, `your-number.tsx`, `demo-tour.tsx`,
  `persona-switcher.tsx` + `personas.ts` (demo-only role play),
  `use-demo-clock.ts` (time advance), `use-ledger.ts`.
- **`transfer-workflow.ts`** — the simulated network layer between click and
  demo ledger: optimistic UI, commit-only-on-success, chaos mode
  (`?chaos=1`, 20% failure). Has its own unit test.
- **Workspace**: `workspace-shell.tsx`, `workspace-boot.tsx`,
  `workspace-empty.tsx`, `workspace-activity.tsx`, `org-members.tsx`,
  `org-invites.tsx`, `org-switcher.tsx`, `create-org-form.tsx`,
  `billing-card.tsx`, `bank/` (Plaid Link UI).
- **Chrome/shared**: `app-shell.tsx` (demo), `nav-shell.tsx`,
  `site-footer.tsx`, `fiction-notice.tsx`, `auth-nav.tsx`, `logo.tsx`, `theme-toggle.tsx`,
  `demo-badge.tsx`, `snapshot-banner.tsx` (rates degradation banner),
  `as-of.tsx`, `money-text.tsx`, `stat-card.tsx`, `rate-stat.tsx`,
  `sparkline.tsx`, `yield-curve-mini.tsx`.
- **`analytics.tsx`** — Vercel Web Analytics wrapper: strips query strings
  in `beforeSend`, defines the **closed funnel-event union**. Extend the
  union deliberately; never add PII/amount props.
- `components/ui/` — shadcn/ui generated components, customized in place.

## Database

Schema: `lib/db/schema.ts`. Migrations (append new, never edit old):

| File | Contents |
| --- | --- |
| `drizzle/0000_init-ledger.sql` | Orgs, accounts, journal, transfers, audit |
| `drizzle/0001_append-only-triggers.sql` | **Hand-written** (`drizzle-kit generate --custom`): DELETE/UPDATE-forbidding triggers on posted history |
| `drizzle/0002_orgs-invites-audit-source.sql` | Members, invites, audit `source` |
| `drizzle/0003_billing.sql` | `organization_billing` |
| `drizzle/0004_plaid-bank-data.sql` | `plaid_items/accounts/transactions` + revoked⇒empty-token check |

Append-only tables (trigger-enforced — never try to UPDATE/DELETE):
`ledger_entries`, `ledger_lines`, `audit_events`, `transfer_events`.

## "Where do I change X?"

| Change | Where |
| --- | --- |
| Plan prices, tiers, entitlements, pricing copy | `lib/billing/plans.ts` (only there — page + gates both read it) |
| Rounding / money arithmetic policy | `lib/money/money.ts` (never at call sites) |
| Rate sources or caching cadence | `lib/rates/` (`index.ts` for cache, one module per source) |
| Transfer rules (cutoff, dual approval, states) | `lib/ledger/transfers.ts` (pure machine — both backends run it) |
| Roles/permissions | `lib/orgs/roles.ts` (`can()`), enforcement via `guardLedger` + actions |
| Audit event kinds | `lib/ledger/audit.ts` + `lib/ledger/types.ts` |
| Security headers / CSP hosts | `next.config.ts` |
| Rate-limit rules/budgets | `lib/observability/rate-limit.ts` |
| PII scrubbing patterns | `lib/observability/scrub.ts` |
| Funnel analytics events | `components/analytics.tsx` (closed union) |
| Demo seed data | `lib/ledger/seed.ts` (deterministic — tests/screenshots depend on it) |
| The fictional-company notice | `components/fiction-notice.tsx` (one sentence, used everywhere) |
| Contact email | `CONTACT_EMAIL` in `lib/billing/plans.ts` |
| Uptime probe URLs | `.github/workflows/uptime.yml` (`UPTIME_BASE_URL` fallback) |

## Search tips

- Money bugs: grep for `bigint` misuse — any `number` arithmetic on cents or
  `parseFloat` near money is a bug by definition.
- Rate arithmetic may only exist where `decimal.js` is imported: `lib/rates`
  ingestion and `lib/money/yield.ts`.
- `grep -rn "server-only"` lists every module that must never reach the
  client bundle.
- e2e specs pin user-visible copy — after any copy change run
  `grep -rn "<old copy>" e2e/`.
- The public marketing claims live in: `app/page.tsx`, `app/about`,
  `app/docs`, `app/pricing`, `app/disclosures`, `README.md` — all bound by
  `docs/compliance.md`.
