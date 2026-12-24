# Conventions and hard rules

These are the rules that fail CI, violate a locked decision
(ARCHITECTURE.md), or break a promise the product makes. Ordered by how
likely an agent is to trip on them. The "why" for each lives in
[docs/decisions.md](../decisions.md) (ADR numbers cited).

## Money and rates (ADR-1, ADR-2, ADR-3)

1. **Every monetary amount is integer cents in a `bigint`.** Never `number`,
   never floats, anywhere money flows — including the database (`BIGINT`
   columns). If you're doing arithmetic on money with `number`, stop.
2. **Rates and yields are decimal strings** (`"4.33"`) end to end.
   `decimal.js` is allowed in exactly two places: `lib/rates` ingestion and
   `lib/money/yield.ts`. A `Decimal` must never reach the ledger domain.
3. **Rounding policy is decided in `lib/money`, once.** Operations that can
   produce fractions take an explicit rounding mode (default banker's).
   Don't round at call sites.
4. **Balances are derived, never stored.** No `balance` column, no cached
   balance field — fold the journal (`deriveBalances` / `selectBalances`).
   (Plaid balance snapshots are *observations* of an external authority,
   not derived claims — that's the documented exception, ADR-13.)
5. Splitting an amount? Use `allocate` (largest-remainder) from `lib/money`
   — parts always sum to the input. Never write your own split loop.

## Server/client boundary (ADR-4)

6. **Never call FRED or Treasury from the browser.** All rate data flows
   through server-side `getRatesBundle()`. `FRED_API_KEY` has no
   `NEXT_PUBLIC_` prefix and must never appear in a client bundle.
7. Respect `server-only` poisoning. Client code imports from the client-safe
   entries: `lib/ledger/index.ts`, `lib/orgs/index.ts`, `lib/billing`'s
   `plans.ts`, `lib/rates/types`. If TypeScript lets you import it but the
   module has `import "server-only"`, it will crash the client build.
8. New env vars: server-only by default; `NEXT_PUBLIC_` only for values that
   are genuinely public (currently only the Clerk publishable key).

## Persistence and tenancy (ADR-10, ADR-11)

9. **Append-only means append-only.** `ledger_entries`, `ledger_lines`,
   `audit_events`, `transfer_events` have DELETE/UPDATE-forbidding triggers
   (`drizzle/0001`). Never relax the triggers, never add FK cascades that
   would delete through them. Erasure is soft-delete + anonymize, never a purge of the books.
10. **Tenancy is structural.** Every customer-data row carries `org_id`;
    foreign keys are composite on `(org_id, …)`; a ledger backend binds to
    exactly one org at construction. Never write a query that could cross
    orgs; never accept an `orgId` parameter that bypasses the bound backend.
11. **Mutations serialize on the org row lock.** New persistent mutations
    follow the existing pattern in `lib/ledger/postgres.ts` /
    `lib/orgs/service.ts`: take the org lock, act, append audit, commit.
    This is what keeps audit sequence numbers dense.
12. Only `lib/ledger/postgres.ts` and the `lib/orgs` / `lib/billing` /
    `lib/bank` services query `lib/db` tables. Everything else goes through
    their interfaces.
13. Schema changes go through Drizzle migrations, checked in
    (`pnpm db:generate`; hand-written SQL via
    `drizzle-kit generate --custom`). Never edit an existing migration.

## Authorization (ADR-11, ADR-12)

14. **Server-side gates are the gate; UI is manners.** Every permission and
    entitlement check happens where the action happens (server action,
    route handler, server component). Hiding a button is never enforcement.
    Pattern: `can(role, permission)` + `guardLedger` for viewers.
15. **Only the Stripe webhook writes subscription state.** There is no
    Checkout (ADR-15). Same shape for Plaid: lifecycle changes flow
    through the signature-verified webhook / documented transitions.
16. Server actions re-authenticate and re-check `can()` inside the action —
    never trust the client's claim of role or org.
17. An org must always have an owner (`last_owner` invariant). Membership
    mutations append `org` audit events — every one, no silent changes.

## Secrets and logging (ADR-13, ADR-14)

18. **Never log a raw Plaid error** — it embeds `PLAID-SECRET` and the
    access token. Reduce to `error_code` (`PlaidRequestError`) before
    logging or rethrowing. Plaid access tokens exist in plaintext only
    inside a Plaid call; at rest they are AES-256-GCM ciphertext.
19. **All logging goes through `logEvent`** (`lib/observability`) — one JSON
    line, scrubbed. No `console.log` in server code. Log codes and ids,
    never payloads. Event names: stable lowercase `snake_case`.
20. **Rate limiting fails open and is never authorization.** If you add a
    mutating entry point, give it a named sliding-window rule; if Redis is
    down the check passes with a log line.
21. Analytics (`components/analytics.tsx`) is a **closed event union**:
    extend the union for new funnel events; never attach user input, ids,
    amounts, or query strings.

## Honesty rules (the product's identity)

22. **Never present a simulated capability as live.** "Simulated"/"demo"/
    "sandbox" labels stay. Pricing copy marks features "live" vs "not built"
    the same way.
23. **The Meridian demo is never gated** — no account, no card, no plan.
24. **Idle is fictional, and every public page says so** with the shared
    notice in `components/fiction-notice.tsx`. No sign-up, waitlist,
    invitation or checkout may come back (ADR-15).
25. Public copy must satisfy the claim rules and PR checklist in
    [docs/compliance.md](../compliance.md). Stripe stays in test mode and
    `PLAID_ENV=sandbox`.

## Framework and UI

25. Read [nextjs-16.md](nextjs-16.md) before writing `app/` code: async
    `params`/`cookies`, `"use cache"`, Suspense-wrapped dynamic reads,
    `proxy.ts` not `middleware.ts`.
26. The landing page and demo staying **static** is a locked performance
    decision — no uncached dynamic reads there; no nonce-based CSP.
27. Any new third-party script/frame host requires the CSP allowlist in
    `next.config.ts` updated in the same PR (and a reason — the current
    list is exactly Clerk, Plaid Link, Cloudflare Turnstile).
28. React lint (`eslint-config-next` + hooks rules) bans setState-in-effect
    patterns; for client persistence reads use the
    `useSyncExternalStore` pattern (`components/demo-tour.tsx` is the
    reference implementation).
29. Presentational components take pre-formatted strings or bigint cents —
    they never do money math (`components/README.md`).
30. Time in the demo only moves forward (ADR-9), and it advances through
    the state machine (settle, post, mature) — never by shortcut writes.

## Process

31. **Changing a locked decision requires updating ARCHITECTURE.md in the
    same PR.** If your change contradicts a section there, either rethink
    or update the doc alongside — silence is not an option.
32. Copy changes: `grep -rn "old copy" e2e/` — several specs pin exact
    user-visible strings and CI will fail.
33. Branch naming to date: `prompt-N-description`. PRs merge to `main` with
    CI green (typecheck, lint, unit+coverage, audit, e2e; db suite on PRs
    with Neon secrets).
34. Coverage gates are real (`vitest.config.ts`): `lib/money` and
    `lib/analysis` at **100% everything**; the other lib modules at
    95/90/85/95. New lib code needs tests that keep the bar.
