# Idle: demo → company. Prompt pack for future agents.

Idle is now a real company. This file is a sequenced set of self-contained
prompts to hand to future agents, one per session. Run them roughly in order —
later prompts assume earlier ones landed.

**Non-negotiable guardrails (paste into every session):**

> Idle is a real company. The Meridian Robotics environment is our public
> product demo — keep it, polish it, never delete it. Two rules on wording:
> (1) Remove all "portfolio project / fictional startup / built to impress
> hiring managers" framing — Idle is a company, not a code sample.
> (2) Never claim a capability is live when it is simulated. The demo ledger
> and simulated bank connection stay labeled as "demo" / "sandbox" until the
> real implementation ships; remove a "simulated" label only in the same PR
> that ships the real thing. Marketing may describe the roadmap as roadmap.

---

## Prompt 1 — Content reframe: portfolio demo → company with a product demo

> Reframe the Idle codebase's public-facing content from "portfolio demo" to
> "real company with a public interactive demo." Do a full sweep:
> `grep -rn "fictional\|portfolio\|hiring\|demo purposes\|not a financial product" --include="*.md" --include="*.tsx" --include="*.ts" .`
> (exclude node_modules). Known hotspots: `README.md` (intro, license section
> line ~155), `app/page.tsx` (hero + meta description), `app/layout.tsx`
> (metadata), `components/site-footer.tsx`, `components/demo-badge.tsx`,
> `docs/launch.md`.
>
> Rewrites, not deletions:
> - "Portfolio demo for a fictional startup" → "Idle — treasury automation for
>   startups. You're viewing the interactive demo (sample company: Meridian
>   Robotics)."
> - The demo badge and "what's real vs simulated" explainer STAY, reworded from
>   confession to feature: "This demo runs on a sample ledger with live market
>   rates. Sign up for early access to connect real accounts." Meridian
>   Robotics stays clearly marked as sample data.
> - README becomes a company README: what Idle does, demo link, product status
>   section (what's live vs in development — keep it truthful), tech overview.
> - Footer: company identity, demo notice, links to ToS/privacy (Prompt 7).
> - Landing page: sell the problem (idle cash forgoes yield), CTA pair:
>   "Try the live demo" + "Join the waitlist."
> Do NOT remove truthful "simulated ledger" labels inside the demo. Do NOT add
> claims of real custody, real transfers, or real customers. Run the e2e suite
> (`e2e/landing.spec.ts` etc.) and update assertions that pinned old copy.

## Prompt 2 — Waitlist + early-access funnel

> Add a waitlist to Idle (Next.js App Router, Vercel). Email capture on the
> landing page and demo badge CTA, stored server-side (Neon Postgres via
> Vercel Marketplace — provision with the vercel:marketplace flow if not yet
> linked), double-opt-in confirmation email (Resend), honeypot + rate limit.
> Add a minimal `/admin/waitlist` view gated behind auth once Prompt 3 lands.
> This is the first real customer data Idle stores: add a data-retention note
> to the privacy policy and never log raw emails.

## Prompt 3 — Accounts and authentication

> Add real user accounts to Idle using Clerk via the Vercel Marketplace
> (vercel:auth skill). Public routes: landing page, `/share`, and the Meridian
> Robotics demo (demo stays zero-friction — no signup wall). Authenticated
> routes: a new `/app` workspace where a signed-in user gets their own empty
> ledger workspace. Middleware-based route protection, sign-in/sign-up pages
> matching the existing design system, session handling per Clerk's current
> Next.js docs (read node_modules/next/dist/docs first — this Next.js version
> has breaking changes). Keep the persona-switcher demo-only.

## Prompt 4 — Persistent ledger: database-backed customer data

> Move Idle's ledger from the in-memory/seeded demo store (`lib/ledger/`) to
> Neon Postgres (Drizzle ORM). Preserve the locked design decisions in
> ARCHITECTURE.md: bigint-cents money math (store cents as BIGINT, never
> floats), event-sourced transfer states, cutoff-rule stamping at initiation.
> Schema: organizations, users↔orgs, accounts, ledger_entries (append-only),
> transfers (state machine mirroring `components/transfer-workflow.ts`).
> The demo keeps using the seeded in-memory store — same interface, two
> implementations behind `lib/ledger/index.ts`. Migrations checked in, tests
> against a real Postgres in CI (Neon branch per PR). All customer financial
> data is tenant-scoped at the query layer — no cross-org reads possible by
> construction.

## Prompt 5 — Organizations, roles, and audit log

> Add multi-tenancy UX to Idle: create/join an organization, invite teammates
> by email, roles (owner / admin / viewer — viewers can't initiate transfers),
> and an append-only audit log (who did what, when, from where) surfaced in
> the activity view. Wire the existing `company-switcher.tsx` to real orgs for
> signed-in users while keeping its demo behavior in the sandbox. Audit log is
> a compliance foundation — immutable, exportable to CSV like the existing
> activity export.

## Prompt 6 — Premium tiers and billing

> Add subscription billing to Idle with Stripe (Checkout + customer portal +
> webhooks, signature-verified). Tiers:
> - **Demo** (free, no card): the Meridian Robotics sandbox, unchanged.
> - **Starter** (free): 1 org, 2 seats, read-only bank balances, yield-lost
>   analytics on real balances.
> - **Growth** ($): unlimited seats, ladder planning on real balances, CSV +
>   API export, audit log retention.
> - **Scale** ($$$, "talk to us"): SSO, custom policies, dedicated support.
> Gate features server-side (never client-only). Prices in a config module.
> Do not gate the demo — it's the top of the funnel. Add a pricing page whose
> copy distinguishes live features from "coming soon" truthfully.

## Prompt 7 — Legal, terms, and honest disclosures

> Draft the legal/compliance surface for Idle (mark all output "draft — for
> review by counsel," not legal advice): Terms of Service, Privacy Policy
> (waitlist emails, Clerk PII, financial data from Prompt 4), cookie/consent
> stance, and a `docs/compliance.md` mapping what Idle may NOT claim or do
> until it has the right footing — e.g., moving customer funds or purchasing
> T-bills requires a licensed partner (BaaS bank, broker-dealer); "not FDIC
> insured" style disclosures; no personalized investment advice. Add a
> product-status/disclosures page linked from the footer. This file is the
> guardrail that keeps marketing claims and product reality in sync.

## Prompt 8 — Real bank data, read-only first

> Integrate Plaid (sandbox first) so signed-in users can connect real bank
> accounts read-only: balances and transactions only, no money movement.
> Feed real balances into Idle's existing analytics — the yield-lost counter
> and ladder planner (`components/yield-lost-counter.tsx`,
> `components/tbill-ladder.tsx`) now compute against the user's actual cash.
> This is the wedge: real insight, zero custody risk. Transfers remain
> demo-only and labeled as such; the transfer workflow against real accounts
> is blocked on a licensed partner (see docs/compliance.md). Encrypt access
> tokens at rest, never log them, add token-revocation handling.

## Prompt 9 — Investor-facing story

> Build Idle's investor surface: a concise `/about` page (thesis: startup
> treasuries hold idle cash losing real yield; Idle quantifies it and will
> automate it), team section, and a one-page memo in `docs/pitch.md` — problem,
> product status (live demo + real-balance analytics vs. roadmap: custody via
> partner), market, model (SaaS tiers from Prompt 6), ask. Every product claim
> in it must match docs/compliance.md and the actual codebase — investors
> diligence the repo; the honest version is the fundable version. Include
> real traction metrics only (waitlist count, demo engagement from Prompt 10).

## Prompt 10 — Production hardening and observability

> Production-harden Idle: Sentry (or Vercel-native) error tracking, structured
> logs with PII scrubbing, rate limiting on all mutating routes (Upstash Redis
> via Vercel Marketplace), security headers/CSP, dependency audit in CI,
> uptime check on the landing page and demo, and privacy-respecting analytics
> (demo engagement, waitlist conversion) to feed Prompt 9's traction numbers.
> Extend `docs/qa.md` with the new auth/billing/Plaid surfaces.

---

**Sequencing note:** 1 → 2 → 3 → 4 are the critical path. 5–6 monetize,
7 must land before any paid tier or real-data marketing goes live, 8 needs
4 + 7, 9 anytime after 2, 10 before real customer data at any scale.
