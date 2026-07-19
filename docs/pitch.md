# Idle — investor memo

> One page. Every product claim below is written under the same rule as the
> rest of Idle's surfaces (docs/compliance.md): present tense means shipped
> and enforced in this codebase; everything else is labeled roadmap.
> Investors are invited to diligence the repo against this memo — the honest
> version is the fundable version. Last checked against the codebase:
> 2026-07-18.

## Problem

Startups raise cash and park it. Checking earns roughly nothing while
13-week T-bills pay real yield, so a treasury of a few million dollars
quietly forgoes tens of thousands of dollars a year — often more than a
salary. Founders don't fix this because the fix looks like a bank's
treasury desk: brokerage accounts, ladders, settlement calendars, approval
controls. The finance-team version of the tooling exists; the
two-person-startup version does not.

## Product & status

**Live today** (all verifiable in the repo and at the production site):

- **The interactive demo** — the full product on a sample company (Meridian
  Robotics): live SOFR / fed funds / T-bill auction / yield-curve data, a
  deterministic simulated ledger, the transfer state machine with dual
  approval and cutoff rules, the T-bill ladder planner, and the yield-lost
  counter. No sign-up. The demo is the top of the funnel and is never gated.
- **Real workspaces** — accounts (Clerk, waitlist-gated), organizations
  with owner/admin/viewer roles and invitations, a persistent
  Postgres-backed ledger that is tenant-scoped by construction, and an
  append-only audit log with CSV export.
- **Real-balance analytics** — read-only bank connections via Plaid:
  balances and transactions only, tokens encrypted at rest (AES-256-GCM),
  revocation honored on every path. The yield-lost counter and ladder
  planner run against the customer's actual cash. Currently on Plaid's
  **sandbox** (labeled in-product); production credentials flip on when
  counsel confirms the privacy footing — the gate is documented in
  docs/compliance.md.
- **Billing rails** — Stripe Checkout, customer portal, and
  signature-verified webhooks, with entitlements enforced server-side. In
  **test mode** until counsel review completes (same gate discipline).

**Roadmap** (not live, and not described as live anywhere on our surfaces):

- **Custody and money movement via a licensed partner.** Moving customer
  funds needs a partner bank / BaaS provider; buying T-bills for customers
  needs a broker-dealer partner. Both are hard-gated in
  docs/compliance.md — the demo simulates them and says so. This is the
  wedge strategy, not a gap: read-only insight first (zero custody risk,
  builds trust and data), automation second, on a partner's license.
- Production Plaid, live billing, API keys, SSO/SAML, custom approval
  policies — each marked "coming soon" on the pricing page until shipped.

## Market

Every venture-backed startup is a treasury the day the round closes, and
the money math is per-customer obvious: at recent published rates near 4–5%,
$2M of idle cash forgoes ~$80–100k/yr; the yield on a single mid-size
seed round pays for years of SaaS. Thousands of US startups raise venture
rounds every year, and the incumbent options are a spreadsheet, a private
bank's minimums, or enterprise treasury software — nothing built for a
two-person finance function. Adjacent proof that the demand is real:
startup-treasury products at neobanks (sweep accounts, treasury tiers) are
retention features for their deposits; Idle is the independent, tool-first
version that meets startups at whatever bank they already use.

## Model

SaaS subscriptions (Stripe), priced per workspace — enforced in code today,
charging live when the counsel gate clears:

| Tier | Price | What it buys |
| --- | --- | --- |
| Demo | Free, no account | The sandbox. Top of funnel, never gated. |
| Starter | Free | 1 org, 2 seats, read-only bank balances, yield-lost analytics on real balances. |
| Growth | $49/mo | Unlimited seats/orgs, full audit history + export, ladder planning on real balances. |
| Scale | Sales-assisted | Security & policy requirements (SSO, custom approval policies — roadmap-flagged). |

When custody ships via a partner, the natural expansion is pricing on
assets automated, on top of the SaaS base. That is a roadmap sentence, not
a revenue line.

## Traction

Honest and early — this section reports real numbers only:

- The demo and site are live in production (idle-woad.vercel.app).
- The early-access waitlist (Clerk) is live. **Waitlist count as of
  2026-07-18: 0** — it opened pre-marketing, and no distribution push has
  happened yet.
- Demo-engagement analytics are **not yet instrumented** (privacy-respecting
  analytics are scheduled with the production-hardening work,
  docs/prompts.md Prompt 10). Engagement numbers will appear here when they
  are measured, not before.

## Ask

Raising a pre-seed of **$[amount — founder to set]** for roughly 18 months
of runway. Use of funds, in order:

1. **Legal footing** — form the Delaware C-corp (no entity exists yet;
   docs/compliance.md tracks this), counsel review of terms/privacy/
   disclosures, and the partner diligence (BaaS bank, broker-dealer) that
   unlocks the custody roadmap.
2. **Distribution** — turn the live demo into a funnel: content around the
   yield-lost number, launch, and the first hundred connected (read-only)
   treasuries.
3. **Product** — production Plaid, live billing, and the partner-based
   transfer rails once the footing exists.

Team today: Justin Notarfrancesco, solo founder (justin@notar.nyc),
building product, engineering, and the compliance discipline end to end.
The pitch is the repo: a treasury product whose marketing cannot outrun its
codebase, because the same file gates both.
