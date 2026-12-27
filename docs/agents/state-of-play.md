# State of play

**Written 2026-07-19, updated 2026-12-24.** This file goes stale — verify anything
load-bearing against `git log`, the branch list, and `docs/qa.md`, and
update this file when you ship something that changes it.

## What Idle is

A **fictional** treasury automation company, built as a portfolio demo.
The rates, the ledger math and the tests are real; the
company, customers and money are not. Earlier docs and copy called it a real
company; that was corrected on 2026-12-24 (ADR-15). Production:
**https://idle-woad.vercel.app**. Public interactive demo (sample company:
Meridian Robotics) + a sign-in-only workspace for accounts that already
exist. Nothing moves real money (docs/compliance.md).

## Shipped (Phase 1 — all merged to `main`)

Each landed as a `prompt-N-*` branch/PR, in order. This is history: items
1, 3, 7 and 9 and the sign-up, invite and checkout parts of 2, 5 and 6 were
undone by the change in the next section.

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

## Fictional-company change (2026-12-24, ADR-15)

- Every public page carries the notice in `components/fiction-notice.tsx`.
- `/waitlist` and `/sign-up` redirect to `/dashboard` (`next.config.ts`).
- The invite and Checkout server actions are deleted, so no code path creates
  an account or a subscription. `lib/closed-doors.test.ts` keeps it that way.
- Sign-in, the workspace, the Stripe webhook and the billing portal still work
  for accounts that already exist. No data was deleted.
- Clerk itself must also refuse new accounts: set **Restricted** sign-up mode
  in the Clerk dashboard. At the time of the change it was `waitlist` with 0
  entries, 0 pending invitations and 1 user.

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
   `sign_up.mode: "waitlist"`, re-checked 2026-12-24). Restricted mode should
   replace it; see the fictional-company section above.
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
that was never set up.

## Rates: stale-data incident (fixed 2026-12-24)

FiscalData's `auctions_query` has published no bill results since the
2026-10-15 auctions, so the site showed the 2026-10-13 13-week rate as live
for ten weeks. Auctions now also come from TreasuryDirect, every value has an
age limit, and `/api/rates` is no longer prerendered. Details and limits:
[lib/rates/README.md](../../lib/rates/README.md). FiscalData is still read, so
it resumes by itself if Treasury fixes it.

## Known issues / debt

- **`/debug` is live, unlinked, and unauthenticated in production.** Its
  fate (gate/dev-only/delete) is a decision for Justin — flag it, do
  not silently ship changes that depend on it.
- Hardcoded identity: prod URLs point at `idle-woad.vercel.app`; the
  contact is a link to Justin's own site (`CONTACT_URL` in
  `lib/billing/plans.ts`); don't spread new hardcoded URLs.
- `public/screenshot-dashboard-{light,dark}.png` predate the logo pass.
- No `app/sitemap.ts` / `app/robots.ts` yet (planned; keep `/app`,
  `/debug`, auth routes, and `/share` out of any index — `/share` carries
  cash amounts in query params).
- Stripe is **test mode** and Plaid is **sandbox** deliberately, and
  permanently: Idle is fictional. Do not "fix" this.

## Roadmap

Idle is a portfolio demo, so there is no company roadmap: no legal entity,
counsel, fundraising, live billing, marketing launch or paid acquisition. The
old prompt pack in `docs/prompts.md` (local-only, gitignored) planned those and
is superseded.

What could still be worth doing, all of it demo quality:

- decide what happens to `/debug`
- retake the dashboard screenshots
- add `app/sitemap.ts` and `app/robots.ts`
- a UX and accessibility pass over the public pages

The demo is never collateral damage.
