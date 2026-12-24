# State of play

**Written 2026-07-19, updated 2026-12-24.** This file goes stale — verify anything
load-bearing against `git log`, the branch list, and `docs/qa.md`, and
update this file when you ship something that changes it.

## What Idle is

Treasury automation for startups, pivoted from portfolio demo to real
company. Production: **https://idle-woad.vercel.app** (custom domain is a
pending roadmap item). Public interactive demo (sample company: Meridian
Robotics) + authenticated customer workspace. Nothing moves real money;
real money movement is blocked on a licensed partner
(docs/compliance.md).

## Shipped (Phase 1 — all merged to `main`)

Each landed as a `prompt-N-*` branch/PR, in order:

1. Company reframe of all public copy (demo stays, labeled honestly).
2. Clerk auth + the `/app` workspace — `proxy.ts`, resource-based
   `auth.protect()` (branch `prompt-2-clerk-auth`).
3. Clerk-native waitlist at `/waitlist` (PR #2).
4. Persistent ledger in Neon Postgres (Drizzle), demo stays in-browser —
   one `LedgerBackend` interface, two implementations (PR #7).
5. Organizations, roles (owner/admin/viewer), email invites, append-only
   audit log with source (IP · client) — landed within PR #7's branch.
6. Stripe subscription billing (test mode), server-side plan gates,
   pricing page from `lib/billing/plans.ts` (PR #8).
7. Legal surface: Terms, Privacy, `/disclosures`, `docs/compliance.md` —
   all drafts "for review by counsel" (PR #9).
8. Plaid read-only bank connections (sandbox), token crypto, revocation,
   real-balance analytics (PR #10).
9. Investor surface: `/about`, public `/docs`, `docs/pitch.md` (PR #11).
10. Production hardening: `onRequestError` logging, PII scrubbing, Upstash
    rate limits (fail-open), CSP/security headers, dependency audit,
    uptime probe, funnel analytics (PR #12, merged 2026-07-19).
11. Activation sweep: issue-based uptime alerts, dated QA entries, Upstash
    rate-limit verification drill, org-switcher fixes, Neon preview-branch
    cleanup (PR-close too), UI polish (PR #13, merged 2026-07-19).

## In flight right now

- **`agent-docs`** (this branch) — adds `docs/agents/`; also carries
  uncommitted local work on the demo ledger store (a `DemoAdvanceReport`
  on the clock-advance path, store + store tests) and demo-badge/app-shell
  polish. Don't clobber those working-tree changes.
- A QA sweep (2026-07-20, in-session) filed fixes for: weekend cutoff-banner
  copy in `components/transfer-sheet.tsx`, weekend/holiday T-bill maturity
  dates in `lib/analysis/ladder.ts`, a raw ISO timestamp in the transfer
  "initiated" audit description (`lib/ledger/transfers.ts`), a raw ISO
  auction date on `/share`, and local full-suite Playwright flakiness
  against `next dev`.

## Activation status (verified 2026-07-19 during the activation sweep)

The Prompt-10 systems shipped dormant and have since been switched on —
the activation branch that carried the verification merged as PR #13:

1. `FRED_API_KEY` — **set on Vercel Preview + Production** (prod
   `/api/rates` reports `source: "live"`); still absent from the
   Development env and `.env.local`, so local dev serves `mixed`.
2. Clerk **waitlist mode** — **ON** (frontend API reports
   `sign_up.mode: "waitlist"`); verified the demo, `/share`, and
   `/waitlist` stay reachable signed-out.
3. Neon CI secrets — **present since 2026-07-16**; the per-PR db job
   verified green (branch `ci/pr-12`). Gotcha: the Neon-Vercel integration
   also creates a `preview/<branch>` DB branch per preview deploy and the
   free plan caps at 10 branches — cleanup now handled in
   `neon-branch-cleanup.yml`.
4. Upstash Redis — **provisioned 2026-07-19** (`KV_REST_API_*` in all envs)
   and **verified enforcing** locally (flood drill: 240 through, then 429).
   Deployed environments arm on their next deploy.
5. Uptime alerts — `uptime.yml` (merged in PR #13) opens/closes a single
   `uptime`-labeled GitHub issue on failure/recovery; the failure drill is
   still pending. Note: GitHub stretches the 15-min cron to ~3h gaps on
   this repo.

Also: production currently runs the Clerk **development** instance
(`pk_test`) — the Clerk production instance requires the custom domain
that hasn't landed yet.

## Rates: stale-data incident (fixed 2026-12-24)

FiscalData's `auctions_query` has published no bill results since the
2026-10-15 auctions, so the site showed the 2026-10-13 13-week rate as live
for ten weeks. Auctions now also come from TreasuryDirect, every value has an
age limit, and `/api/rates` is no longer prerendered. Details and limits:
[lib/rates/README.md](../../lib/rates/README.md). FiscalData is still read, so
it resumes by itself if Treasury fixes it.

## Known issues / debt

- **`/debug` is live, unlinked, and unauthenticated in production.** Its
  fate (gate/dev-only/delete) is a decision for the founder — flag it, do
  not silently ship changes that depend on it.
- Hardcoded identity: prod URLs point at `idle-woad.vercel.app`; sales
  contact is a personal address (`SALES_EMAIL` in `lib/billing/plans.ts`,
  `notar.nyc` appears in several places) — a custom-domain + branded-email
  sweep is a planned roadmap item; don't spread new hardcoded URLs.
- `public/screenshot-dashboard-{light,dark}.png` predate the logo pass.
- No `app/sitemap.ts` / `app/robots.ts` yet (planned; keep `/app`,
  `/debug`, auth routes, and `/share` out of any index — `/share` carries
  cash amounts in query params).
- Stripe is **test mode** and Plaid is **sandbox** deliberately — gated on
  legal entity + counsel review, not on engineering. Do not "fix" this.

## Roadmap (summary)

The full sequenced prompt pack is `docs/prompts.md` — **local-only,
gitignored** (ask the founder if missing). Broad strokes:

- **Phase 2 (polish)**: activation sweep (merged, PR #13) → custom domain →
  full-surface UX audit (incl. `/debug` fix) → first-run workspace
  onboarding → SEO/sitemap/changelog → quality regression sweep.
- **Phase 3 (company)**: entity formation memo → counsel engagement →
  billing go-live (hard-gated on entity + counsel) → marketing launch →
  paid-acquisition experiments → ops stack → **deletion flows** (build the
  erasure mechanisms the Privacy Policy already promises; soft-delete +
  anonymize, never purging append-only books).

Sequencing rules that bind agents: legal gates before money gates (entity →
counsel → Stripe live); domain before anything origin-sensitive (auth,
billing, Plaid break silently on origin mismatch); the demo is never
collateral damage.
