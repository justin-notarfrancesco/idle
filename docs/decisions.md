# Architecture decision records

Short answers to the questions this codebase should raise. The decisions
themselves are locked in [ARCHITECTURE.md](../ARCHITECTURE.md); this file is
the reasoning. Each record is written the way I'd answer it out loud.

## ADR-1: Money is integer cents in `bigint`

**Why not floats?** `0.1 + 0.2 !== 0.3` is the famous version, but the real
killer in financial UI is *accumulation*: fold six months of journal entries
in floating point and the error compounds silently until a balance is off by
a cent and nobody can say where. A ledger that can be off by a cent is off,
period.

**Why not `number` cents?** `Number.MAX_SAFE_INTEGER` is about $90 trillion
in cents — safe for this demo, but "safe until someone multiplies" is not a
type-level guarantee. `bigint` makes overflow impossible and, more usefully,
makes *mixing* impossible: you can't accidentally add a float to a `bigint`,
the runtime throws. The type system now enforces the architecture.

**Why not a money library?** Dinero and friends are fine, but money math is
~300 lines and a treasury product has to know exactly where every cent goes.
Owning it also puts the rounding policy (banker's, chosen once) and the
largest-remainder `allocate` next to their property-based tests.

## ADR-2: Rates are decimal strings, parsed only at the edges

A rate like `"4.33"` is *data*, not a quantity you do arithmetic on in the
UI. Keeping rates as strings end to end means no representation loss in
transit, no `4.3299999` in a tooltip, and one obvious grep for everywhere
rate arithmetic happens: the two edges where decimal.js is allowed
(`lib/rates` ingestion, and the point where a rate meets a cent amount).
decimal.js never leaks into the ledger domain — a `Decimal` in a journal
entry would reintroduce exactly the ambiguity `bigint` cents removed.

## ADR-3: Balances are derived, never stored

`selectBalances` folds the journal on every render; there is no `balance`
field anywhere. Storing a balance means storing a *claim* that can drift from
the entries that justify it — then you need reconciliation, which is a
correctness process invented to compensate for a redundancy you chose. A
derived balance can't disagree with the books by construction. The cost is
recomputation, which for a demo-scale journal (thousands of entries) is
microseconds inside a `useMemo`; if it ever mattered, the fix is snapshotting
with entry-hash invalidation, not a mutable balance column.

## ADR-4: Rate data is fetched server-side only

Three reasons, in order: the FRED key stays out of the client bundle
(secrets); the browser never depends on third-party API availability or CORS
posture (resilience); and one server cache means N users cost the upstreams
one request per 6 hours instead of N (courtesy under free-tier rate limits).
`getRatesBundle()` is a single `"use cache"` function with
stale-while-revalidate — users always get an instant cached answer, and
freshness is displayed per figure ("as of" dates) rather than promised.

**Amended 2026-12-24.** Two assumptions here proved false. A 200 from
FiscalData did not mean current data (results stopped in October 2026), so
auctions now come from two Treasury feeds and every value has an age limit.
And the cache's `expire` did not bound what Vercel served from a prerendered
route, so `/api/rates` renders per request and static pages revalidate
against it (`lib/rates/README.md`).

## ADR-5: A checked-in snapshot backs every upstream value

`lib/rates/snapshot.json` is a captured bundle that any individual upstream
failure degrades to — per value, not wholesale, so one FRED hiccup doesn't
take Treasury data down with it. This is why the repo runs with zero API
keys, why CI never depends on a third party, and why the demo can't be
bricked by an API change the week someone important looks at it. The honesty
constraint: the UI must say so (`source: live | mixed | stale | snapshot`
drives a banner), and a pure-snapshot bundle reports the snapshot's capture time as
`fetchedAt`, never pretending to be fresh.

## ADR-6: Transfer transitions are pure functions; the store applies outcomes

Every transition takes `(transfer, context, facts)` and returns the new
transfer plus the journal entries and audit events it produces — or a typed
error. Purity buys three things: the maker-checker rule and the 2 PM ET
cutoff are enforced in the machine where no UI can bypass them; every rule is
unit-testable without mocking a store; and optimistic UI becomes safe,
because the ledger mutation runs only after the simulated network call
succeeds. Rollback is therefore the *absence of a commit*, never a
compensating write — a failed request provably leaves the books untouched,
which chaos mode (`?chaos=1`) exists to demonstrate rather than assert.

## ADR-7: Zustand for the ledger, RSC for everything server-shaped

Server data (rates) never touches client state — React Server Components
fetch it and pass plain props down. The ledger is the one genuinely shared,
client-mutable thing, so it gets the one client store. Zustand over Redux
because the store is small and the ceremony budget was better spent on the
domain model: no providers, no action constants, selector-level subscriptions
for free, and a persistence middleware that handles the `bigint`-aware
serialization the ledger needs. Redux's superpowers (middleware ecosystems,
devtools time travel across large teams) solve problems this app doesn't
have. Local UI concerns stay in plain `useState` — reaching for the store for
a drawer's open flag would be the same altitude error in the other direction.

## ADR-8: The ledger persists to `localStorage`, and corruption is a feature surface

A backend would make the demo heavier to run and no more honest — the point
is the frontend and the domain model, and "nothing leaves your machine" is a
real privacy property for a money-shaped demo. Persisting client-side forced
the failure mode a real product has anyway: what happens when stored state is
garbage? Idle validates on rehydrate and renders an explicit recovery card
(reseed, start over) instead of a white screen — hardened in e2e by literally
writing garbage into the key. The seed is deterministic, so "start over"
reproduces the same six months of history, which keeps screenshots, tests,
and bug reports consistent.

## ADR-9: Time is a first-class demo control, and it only moves forward

Settlement and maturity take banking days; a demo nobody can wait two days
for has to move time, not fake state. The clock offset advances through the
same state machine as real time would (settle what's due, post entries,
mature bills) — never by shortcut writes — and it never rewinds, because a
ledger whose history can un-happen isn't a ledger. This one decision is why
the transfer machine could stay pure: "now" is a context argument, not a
global.

## ADR-10: Customer ledgers persist in Postgres; the demo doesn't move

Signed-in customers get a real ledger on Neon Postgres (Drizzle), while the
Meridian demo keeps its seeded in-memory store — same `LedgerBackend`
interface, two implementations, one pure state machine underneath. Rewriting
the demo onto the database would have made it heavier and *less* honest
(ADR-8's "nothing leaves your machine" still holds for the sandbox), and
rewriting the domain logic for the database would have forked the state
machine — so neither happened: the Postgres backend loads facts, runs the
same transition functions, and persists the outcome atomically.

The database restates the invariants instead of trusting the app: cents are
`BIGINT` columns, journal lines carry positive-amount checks, posted history
(`ledger_entries`, `ledger_lines`, `audit_events`, `transfer_events`) is
append-only via triggers, and the `transfers` row is just a projection of
its event stream. Tenancy is the part that must be impossible to get wrong,
so it isn't a review item: every row carries `org_id`, every foreign key is
composite on `(org_id, …)`, and a query-layer backend is bound to exactly one
organization when constructed. Mutations serialize per org on the
organization row lock, which is what makes dense audit sequence numbers and
double-applied transitions non-issues. The integration suite runs against a
real Postgres — a Neon branch per PR in CI — because a mocked database would
verify none of the above.

## ADR-11: Membership is rows in our database; Clerk is identity only

Clerk ships its own Organizations product, and not using it needs a reason.
The reason is ADR-10: tenancy is structural in *our* Postgres — every
customer row carries `org_id`, and the ledger backend binds to one org at
construction. If membership lived in Clerk, every request would have to
trust a webhook-synced mirror (or a network call) to answer "may this user
touch this org," and the audit log's compliance story would depend on a
second system's availability and history. So `organization_members` and
`organization_invites` are ordinary tables keyed by Clerk user ids: the
membership check is one indexed query in the same database, inside the same
transaction, under the same org row lock that keeps audit sequences dense.

Roles are deliberately three (owner / admin / viewer) and one function
answers everything (`can(role, permission)`). The rule that matters —
viewers can't initiate transfers — is enforced where it can't be bypassed:
`guardLedger` wraps the viewer's ledger backend so mutations return typed
`forbidden` errors before reaching the database. Hiding buttons is UI
manners, not authorization.

Invitations are records first, email second. The `organization_invites` row
is the source of truth; Clerk's invitation API delivers the email
best-effort (it also lets invitees through a closed sign-up, which is why
ADR-15 removed the action that sends them). If delivery
fails — commonly because the address already has an account — the invite
still surfaces in-app for any signed-in user whose verified email matches,
and the UI says exactly which of the two happened. Acceptance requires
holding the invited address, never a forwarded link alone.

The audit log gained its "from where": persistent audit events carry a
`source` column (client IP plus a coarse browser/OS family — a compliance
record, not analytics; full user agents are never stored). Org lifecycle
events (`kind: "org"`) append to the same trigger-protected, append-only log
as the books, so "organization created" is every workspace's event zero and
the activity view is never empty.

## ADR-12: Billing hangs off the organization, and the webhook is the only writer

> Amended by ADR-15: Idle is fictional, so Checkout is gone and the paid tier
> will never go live. The data model and the webhook rule still hold.

Stripe subscriptions attach to organizations, not users — the org is the
tenancy boundary (ADR-10), the seat container, and the thing a finance team
actually buys for. `organization_billing` is one nullable-by-absence row per
org: no row means the free Starter plan, so the common case costs no write
and no Stripe object. The plan catalog (`lib/billing/plans.ts`) is a single
client-safe module holding tiers, display prices, entitlements, and the
pricing page's feature copy; the pricing page renders from it and every
server gate reads from it, which makes "sell it here, forget to enforce it
there" structurally impossible.

Entitlements move only when Stripe says so: `/api/webhooks/stripe` verifies
each event's signature, resolves the organization from the metadata Checkout
stamped onto the subscription, and lands the state idempotently under the
same org row lock as every other mutation — replays converge, plan changes
append exactly one `org` audit event, and a checkout success redirect grants
nothing (it only renders a "processing" note). Statuses where Stripe is
still collecting (`past_due`) keep Growth; terminal ones fall back to
Starter. `scale` is sales-assigned by an operator and sticky against
subscription churn. Gates sit where the action happens: the seat limit is
checked inside the invite/accept transactions, the one-free-org cap in the
create action, and audit retention + CSV export in the server components and
the export route handler. The Meridian demo is deliberately outside all of
it — no account, no card, no gate.

Two honesty rules bind this surface: the pricing page marks every feature
"live" (built) or "not built", and Stripe stays in test mode.

## ADR-13: Bank connections are read-only, and the token is the whole threat model

Plaid is the wedge because read-only needs no money-movement footing: Idle
sees balances and transactions and can never move a cent — there is no
credential in the system that could. That asymmetry (real insight, zero
custody risk) is the idea the demo is built around, so the integration is built to make it
provable rather than asserted. The transfer workflow remains demo-only; the
workspace ladder planner on real balances is planning math with no execution
path, and its footer says exactly why.

What Idle *does* hold is a Plaid access token per connection, which makes
the token the asset to defend. It is encrypted with AES-256-GCM before it
touches Postgres (`lib/bank/crypto.ts` is environment-free and unit-tested
for roundtrip, tamper, and wrong-key), the plaintext lives only inside a
Plaid call, and nothing may log it — including by accident: Plaid request
errors embed the request headers and body (the secret and the token), so
they are reduced to a bare `error_code` before any logging or rethrow.
Revocation is honored on every path it can arrive by — the
`USER_PERMISSION_REVOKED` webhook (signature-verified, like Stripe's),
dead-token API error codes, and in-app disconnect (which calls
`/item/remove` first) — and all of them converge on one transition that
wipes the ciphertext; a DDL check makes `revoked` and an intact token
unrepresentable together.

The `plaid_*` tables look like they violate ADR-3 (balances are never
stored) and don't: ADR-3 is about *derived claims* drifting from the entries
that justify them, and a bank balance is not derived — it is an observation
another system is authoritative for, cached with a `balance_as_of` stamp
exactly like a rate quote. The daily series the yield-lost math folds is
reconstructed from the snapshot minus posted transactions
(`lib/bank/analytics.ts`), pending activity excluded, unknown days counting
zero — rounding toward modesty, same as the demo. Sandbox is a rule, not
a caveat: `PLAID_ENV` stays `sandbox` because a fictional company must not
handle real bank data (docs/compliance.md), and the workspace wears a "Sandbox" badge whenever
that is true, because a simulated bank saying otherwise is the exact
dishonesty rule this repo exists to not break.

## ADR-14: Hardening is platform-native, fail-open, and static-friendly

Production hardening (Prompt 10) added four capabilities, each choosing the
platform's grain over a new vendor:

**Error tracking is Vercel-native, not Sentry.** `instrumentation.ts` exports
`onRequestError`, so every unhandled server error — render, route handler,
server action, proxy — becomes one structured `request_error` log line that
Vercel Observability already collects, groups, and alerts on (and a log
drain can forward anywhere). Sentry would add a DSN secret, a build plugin,
and a second place to look, for grouping we get from the route template the
hook hands us. The trade: no client-side error tracking and no release
tracking — acceptable while the client surface is a demo that ships with its
own e2e suite; revisit when real users report real client bugs.

**Logs are structured JSON with PII scrubbed at the choke point.**
`lib/observability` is the only sanctioned way to log: one JSON object per
line (what log drains index), every field swept by a scrubber that redacts
sensitive key names wholesale and pattern-matches emails, JWTs, Stripe and
Plaid tokens, connection strings, and long digit runs out of every string.
The scrubber is a backstop, not a license — the Plaid rule (ADR-13: errors
reduce to codes before logging) still applies at the call site.

**Rate limits are an abuse brake, and the brake fails open.** Every mutating
entry point — bank, billing, and org server actions; both webhooks; the
audit export — spends against a named sliding-window rule
(`lib/observability/rate-limit.ts`) in Upstash Redis (Vercel Marketplace;
`UPSTASH_REDIS_REST_*` or `KV_REST_API_*`). Budgets are per authenticated
user, per source IP for webhooks. If Redis is absent or down, checks pass
and a structured log line says so: the product's availability must not
depend on the brake's, and the security boundary was never here —
authorization, signature verification, and input validation all hold with
the limiter gone. Limits are set where scripts trip and humans don't.

**The CSP is static, and `'unsafe-inline'` is the admitted cost.** Nonce
CSPs force every page dynamic (the Next.js CSP guide is explicit), which
would un-static the landing page and demo — a locked performance decision.
So the policy lives in `next.config.ts` headers: script sources pinned to
self plus exactly three vendors (Clerk, Plaid's Link CDN, Cloudflare
Turnstile), `frame-ancestors 'none'`, `object-src 'none'`, plus HSTS,
nosniff, and a deny-all Permissions-Policy. When the SRI story stabilizes
(experimental today), hashes can retire `'unsafe-inline'` without giving up
static rendering.

Alongside these: CI audits production dependencies at severity ≥ high on
every push, a scheduled workflow probes the landing page, demo, and
pricing page every 15 minutes for a 200 plus a content marker, and product
analytics stays Vercel Web Analytics (cookieless) with query strings
stripped in `beforeSend` — pathnames and three named demo events
(`components/analytics.tsx`), never user input, ids, or amounts.

## ADR-15: Idle is fictional, so its doors are closed

Idle is a made-up company and a portfolio demo. For a while the site and these
docs presented it as a real one: a waitlist that collected email addresses, a
pricing page with a working Stripe Checkout, an investor memo. A small "Demo"
label is not enough to correct that impression, so the rule is now the
opposite: every public page says plainly that the company is fictional, using
one shared sentence (`components/fiction-notice.tsx`) that e2e checks page by
page.

**Closing sign-up took more than removing a button.** Four paths could bring
in someone new, and each is shut where it runs:

- `/waitlist` and `/sign-up` redirect to the demo in `next.config.ts`, before
  any page or auth code runs.
- `<SignIn>` renders without its combined sign-up mode or sign-up link.
- The invite action is deleted. A Clerk invitation lets its recipient create
  an account even when sign-ups are restricted.
- The Checkout action is deleted. No code creates a Stripe subscription.

`lib/closed-doors.test.ts` fails if any of those calls reappear. The app can't
be the whole gate, though: Clerk's hosted pages and API accept whatever the
Clerk dashboard allows, so sign-up mode there must be **Restricted**.

**What stays.** Existing accounts can sign in, and existing test subscriptions
can be canceled through the portal and are still tracked by the webhook. The
invite and billing service functions stay too, because their integration tests
document the ledger's concurrency rules. Nothing was deleted from Clerk, Stripe
or the database.

**What is still real.** The rates, the money and yield math, the ledger rules
and the tests. The copy says so, because that is the point of the demo.
