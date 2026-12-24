# Recipes for common tasks

Step-by-step playbooks. Each assumes you've read
[conventions.md](conventions.md) and, for `app/` work,
[nextjs-16.md](nextjs-16.md).

## Ship any change (the outer loop)

1. Branch off `main` (`prompt-N-description` or a descriptive name).
2. Make the change with tests (coverage gates are hard — see
   [testing.md](testing.md)).
3. `pnpm typecheck && pnpm lint && pnpm test` locally.
4. If routes/components/copy changed: `pnpm test:e2e` (against dev server
   is fine locally; CI re-runs against the prod build).
5. If a locked decision changed: update `ARCHITECTURE.md` in the same PR.
6. If public copy changed: run the PR checklist in `docs/compliance.md`.
7. PR to `main`; CI must be green. Don't merge with the db suite silently
   skipped if you touched persistent code.

## Change database schema

1. Edit `lib/db/schema.ts` (remember: cents are `bigint` columns; every
   customer-data table carries `org_id`; composite FKs on `(org_id, …)`).
2. `pnpm db:generate` → review the SQL it emits in `drizzle/`.
3. Need triggers/checks the DSL can't express? `pnpm drizzle-kit generate
   --custom` and write the SQL by hand (pattern: `drizzle/0001`, `0004`).
4. Never edit an existing migration; append a new one.
5. Apply locally: `pnpm db:migrate` (against your `DATABASE_URL`).
6. Add/extend integration tests in the relevant `*.test.ts` (they apply
   migrations themselves in `beforeAll`) and run `pnpm test:db` against a
   scratch database.
7. Ask: is this table append-only history? If yes it needs trigger
   protection like `drizzle/0001`. Is it a cached external observation
   (like `plaid_*`)? Then overwrite-on-sync is fine (ADR-13).

## Add a page/route

1. Decide the surface: public marketing (`app/<name>/`), public demo
   (`app/(app)/`), or authenticated workspace (`app/app/` — protection is
   inherited from `app/app/layout.tsx`'s `auth.protect()`).
2. `params`/`searchParams` are Promises — `await` them
   (`PageProps<'/route'>` helper types).
3. Uncached runtime reads (cookies, auth, DB) must sit inside `<Suspense>`
   or the build fails. Static/marketing pages should need none.
4. Add `metadata` (title/description) matching neighboring pages.
5. New third-party script/frame? Update the CSP in `next.config.ts` in the
   same PR.
6. Update `components/site-footer.tsx` / nav if it should be linked, and
   add an e2e spec or extend an existing one.
7. Public pages carry `<FictionNotice>` and must pass `docs/compliance.md`.

## Add a server mutation (server action or route handler)

Follow the existing shape (`lib/orgs/actions.ts`, `lib/bank/actions.ts`):

1. Re-authenticate (`auth()`), resolve org context, re-check
   `can(role, permission)` inside the action — never trust the client.
2. Spend a rate-limit budget: named rule in
   `lib/observability/rate-limit.ts`, per user (per IP for webhooks).
3. Do the work in the env-free `service.ts` layer, inside a transaction
   holding the org row lock.
4. Append an audit event (who, what, when, from where — `lib/orgs/source.ts`
   builds the "from where").
5. Log via `logEvent` — codes and ids only, never payloads.
6. Return typed errors (`{ code: "forbidden" | ... }`), not thrown strings.

## Change user-visible copy

1. Make the change.
2. `grep -rn "<distinctive words of the old copy>" e2e/ docs/ README.md` —
   update pinned e2e assertions and any doc that quoted it.
3. If the copy states a product capability, check it against
   `docs/compliance.md` claim rules ("present tense means built"). New public pages carry
   `<FictionNotice>`.

## Add or change a plan entitlement

1. Everything starts in `lib/billing/plans.ts` — tier, price display,
   entitlement flag, and the pricing-page copy line, in one edit.
2. Enforce server-side **where the action happens** (invite transaction,
   create action, export route, server component) — mirror in UI second.
3. Mark the pricing copy "live" vs "not built" truthfully. Plans are
   illustrative and can't be bought (ADR-15).
4. Never gate the demo.
5. Test at the service layer (`lib/billing/service.test.ts` pattern) and,
   for UI gates, e2e (`pricing.spec.ts`).

## Add a funnel analytics event

1. Extend the closed union in `components/analytics.tsx`.
2. No PII, no user input, no ids, no amounts, no query strings — campaign
   labels and step names only.
3. Fire it from the interaction (see `track-link.tsx` for the link pattern).

## Add a rate source or change caching

1. One module per source in `lib/rates/` (`fred.ts` / `treasury.ts`
   pattern): fetch server-side, zod-validate (`schemas.ts`), normalize to
   decimal strings at this boundary.
2. Add a snapshot fallback path — every value must degrade independently to
   `snapshot.json`, and `source` reporting must stay honest.
3. Caching lives only in `getRatesBundle()` (`"use cache"` + `cacheLife`).
   Don't add per-callsite caches.
4. Carry both `asOf` (data's own observation date) and `fetchedAt` (pull
   time) — the UI shows `asOf`.

## Work on the demo ledger / state machine

1. Transfer rules change in one place: `lib/ledger/transfers.ts` (pure
   functions; typed errors). Both the demo store and Postgres backend run
   the same machine — never fork the logic per backend.
2. The seed (`lib/ledger/seed.ts`) is deterministic; e2e assertions and
   screenshots depend on it. Changing it means sweeping `e2e/`.
3. Time only moves forward, through the machine (ADR-9).
4. Demo mutations ride `components/transfer-workflow.ts`
   (commit-only-on-success; verify rollback under `?chaos=1`).

## Debug in the browser

- Dev server: `.claude/launch.json` defines the `dev` config (port 3000).
- Useful URLs: `/dashboard?chaos=1` (20% simulated network failure),
  `/debug` (internal state page — currently public, known issue).
- Rates freshness: the snapshot banner shows `source`; `/api/rates` returns
  the bundle JSON.
- Demo state lives in localStorage — corrupt it deliberately to see the
  recovery card; "start over" reseeds deterministically.

## Deploy

Vercel deploys `main` automatically (prod: `idle-woad.vercel.app`).
Preview deploys per PR. `vercel:deploy` / `vercel:status` skills are
available in Claude Code sessions. There is no manual deploy step to
remember; env vars are managed with `vercel env`.
