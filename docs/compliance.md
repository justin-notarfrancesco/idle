# Compliance guardrails

> **Draft — for review by counsel.** This document was prepared without a
> lawyer and is not legal advice. It exists so that, until counsel formalizes
> it, marketing claims and product reality cannot drift apart. Where it names
> statutes or regulators it is flagging *questions for counsel*, not stating
> conclusions.

This file is the source of truth for what Idle may and may not claim or do
at its current footing. Every marketing surface — the landing page, pricing,
the README, the investor memo, the disclosures page — must be consistent
with it. **A PR that upgrades a claim must either already be covered by
"What Idle is today" below, or update this file in the same PR with the new
footing that justifies it.**

## What Idle is today

- A **software company**. Idle ships a SaaS product: an interactive treasury
  demo on simulated data, and real workspaces where customers record and
  analyze their own treasury information.
- A **consumer of public market data** (FRED, U.S. Treasury FiscalData,
  treasury.gov), fetched server-side and displayed with per-figure "as of"
  dates.
- A **Stripe merchant** for its own SaaS subscriptions. Stripe processes
  cards; Idle never touches card numbers.

## What Idle is NOT (and must never claim to be)

- **Not a bank** or credit union. Idle holds no deposits.
- **Not a broker-dealer.** Idle does not buy, sell, or effect transactions
  in securities — including T-bills — for anyone.
- **Not an investment adviser.** Idle is not registered with the SEC or any
  state as an RIA and gives no personalized investment advice.
- **Not a money transmitter or custodian.** Idle does not hold, move, or
  take custody of customer funds or securities.
- **Not affiliated with or endorsed by** the Federal Reserve Bank of
  St. Louis (FRED), the U.S. Department of the Treasury, or any institution
  whose public data it consumes or whose name appears in the product.

## What Idle may NOT do until the footing exists

Each row is a hard gate: the capability stays out of the product (and out of
present-tense marketing copy) until the listed footing is in place. "Footing"
means a signed agreement with a licensed partner or Idle's own registration,
as counsel determines.

| Capability | Required footing (for counsel to confirm) | Status |
| --- | --- | --- |
| Moving customer funds (ACH/wire transfers between customer accounts) | A partner bank / BaaS provider with the customer relationship, or state money-transmitter licensing | **Blocked.** Transfers exist only in the demo, on simulated data, and are labeled as such. |
| Purchasing or selling T-bills (or any security) for customers | A broker-dealer partner, or Idle's own broker-dealer registration | **Blocked.** Ladders exist only in the demo; the planner is analytics, not execution. |
| Holding customer funds or securities (custody) | A qualified custodian / partner bank | **Blocked.** No custody, ever, at current footing. |
| Personalized investment advice ("you should buy X", robo-advice, recommendations tuned to a customer's situation) | RIA registration (SEC or state), or a licensed partner | **Blocked.** Idle shows generic math on public rates — what a given balance would earn at published yields — and must present it as information, not a recommendation. |
| Connecting to customer bank accounts, read-only | A data aggregator (Plaid) plus privacy obligations counsel confirms (e.g. GLBA treatment of the data) | **Shipped, sandbox-gated.** The integration is live in the codebase: balances and transactions only, tokens encrypted at rest, revocation honored (`lib/bank`). It runs against Plaid's **sandbox** — labeled as such in-product — and production Plaid credentials flip on no earlier than the PR that lands counsel's confirmation of the privacy obligations (the same gate discipline as Stripe live mode). Read-only is the wedge precisely because it needs no money-movement footing — but it still makes Idle a handler of real financial data; see the data rules below. |
| Paying or advertising yield/interest to customers | Depends entirely on structure — partner bank, sweep program, fund | **Blocked.** Idle quantifies forgone yield; it does not offer yield. |
| Charging live subscriptions (Stripe live mode) | Counsel review of the Terms, Privacy Policy, and disclosures. The "draft — for review by counsel" banners come off in the PR that lands counsel's revisions, and Stripe flips to live mode no earlier than that PR. | **Blocked.** Paid tiers run in Stripe test mode. The legal pages existing as drafts does not satisfy this gate — a ToS nobody has reviewed is scaffolding for the footing, not the footing (ADR-12). |

## Required disclosures

These must appear on the disclosures page (`/disclosures`) and stay accurate:

- **Not FDIC insured.** Idle is not a bank and holds no deposits, so nothing
  at Idle is FDIC-insured. If a future partner-bank program holds customer
  deposits, insurance claims may be made only in the exact form the partner
  approves. Treasury securities are backed by the U.S. government but are
  **not bank deposits, not FDIC insured**, and can lose value if sold before
  maturity.
- **Not SIPC protected.** No brokerage relationship exists at current
  footing, so no SIPC coverage exists or may be implied.
- **Not investment, legal, tax, or accounting advice.** All figures are
  educational math on public data.
- **The demo is simulated.** Sample company, simulated ledger, simulated
  bank connection — labeled in-product wherever it appears.
- **Market data is third-party public data**, displayed with its own "as of"
  dates, and may be delayed or degrade to a checked-in snapshot (the UI says
  which).
- **No affiliation or endorsement** by any data source or institution named.

## Claim rules for every marketing surface

1. **Present tense = live.** A capability may be described in the present
   tense only if it is shipped and enforced in the codebase. Roadmap items
   are described as roadmap ("in development", "coming soon"), never as
   current fact. The pricing page encodes this as `live` / `coming_soon`
   flags in `lib/billing/plans.ts`; the flag flips only in the PR that ships
   the feature.
2. **"Simulated" labels come off only in the PR that ships the real thing.**
   The demo ledger and simulated bank connection keep their "demo" /
   "sandbox" labels until the real implementation lands (AGENTS.md rule).
3. **No regulated-status vocabulary.** Marketing must not use "bank,"
   "banking," "deposits," "insured," "guaranteed," "advisor/adviser,"
   "brokerage," or "we invest your cash" to describe Idle at current
   footing. "Treasury automation for startups" plus an honest live/roadmap
   split is the approved framing.
4. **Yield math is descriptive, never promissory.** "At today's published
   rates, $X of idle cash forgoes ~$Y a year" is fine; "earn $Y with Idle"
   is not, at current footing.
5. **Superlatives about safety or returns are out** ("risk-free," "safe as
   cash," "guaranteed yield") — even about T-bills generally.

## Data-handling rules (feeds the Privacy Policy)

What Idle actually collects today, which the Privacy Policy must match:

- **Identity (Clerk):** name, email, and auth credentials for sign-ups and
  the early-access waitlist. Clerk is the processor; Idle reads profile
  basics and the verified email.
- **Workspace financial records (Neon Postgres):** organizations, members,
  invitations, the customer-entered ledger (accounts, journal entries,
  transfers), and the append-only audit log. Audit events store the client
  IP and a *coarse* browser/OS family (e.g. "Chrome on macOS") — never full
  user-agent strings. This is a compliance record, not analytics.
- **Billing (Stripe):** Stripe customer/subscription ids and subscription
  status. Card numbers never touch Idle.
- **The demo collects nothing.** The sample ledger lives in the visitor's
  `localStorage`; nothing leaves their machine.
- **No analytics or advertising trackers** exist today. When
  privacy-respecting analytics ship (roadmap), the Privacy Policy and cookie
  stance must be updated in the same PR.
- **Cookie stance:** only cookies strictly necessary for authentication
  (Clerk session cookies). No consent banner is required for
  strictly-necessary cookies under the common reading of the ePrivacy rules
  — counsel to confirm — and Idle must not add non-essential cookies without
  adding consent in the same PR.
- **Connected bank data (Plaid + Neon Postgres):** when an organization
  connects a bank account (read-only), Idle stores the institution name,
  account names/masks/types, balance snapshots, and transactions
  (date, description, amount) — no credentials, ever; the user authenticates
  at their bank inside Plaid's flow. Plaid access tokens are stored only as
  AES-256-GCM ciphertext, are never logged (Plaid error objects, which embed
  them, are reduced to an error code before any logging), and revocation is
  honored promptly: revoking at the bank fires a webhook that wipes the
  stored ciphertext, and disconnecting in-app calls Plaid's `/item/remove`
  first. Counsel reviews whether GLBA or state privacy laws attach new
  duties **before production Plaid credentials are enabled**; until then the
  integration runs against Plaid's sandbox and is labeled as such.

## Security attestations (SOC 2)

Not a legal requirement — a CPA-firm attestation against the AICPA Trust
Services Criteria — but it gets its own claim rules because it is the
security credential enterprise buyers ask for and the one startups most
often overstate. The Scale tier targets "finance teams with security and
policy requirements"; those buyers will ask for a SOC 2 Type II report, so
this gates selling Scale in practice.

- **May not claim** "SOC 2", "SOC 2 compliant", "SOC 2 certified", or any
  paraphrase, anywhere, until a report exists. ("Certified" is wrong even
  then — it's an attestation report, and marketing should name the type.)
- **"SOC 2 in progress" / "pursuing SOC 2"** may be claimed only once an
  audit engagement letter is signed with a named firm — not while it is an
  intention.
- **Type I vs Type II must be stated accurately.** Type I attests control
  design at a point in time; Type II attests operating effectiveness over
  an observation window (3–12 months). A Type I may not be presented as,
  or blurred into, a Type II.
- **Timing:** premature today (pre-launch, pre-entity), but note the lead
  time: the usual path is a readiness/automation vendor (Vanta, Drata,
  Secureframe) plus a small audit firm, and a Type II report lands 6+
  months after starting (readiness work, then the 3–12 month observation
  window, then the audit). So "start when the first serious Scale
  prospect asks" really means starting slightly *before* then — treat the
  first credible enterprise conversation as the trigger, not the first
  signed questionnaire. Until then, the codebase should keep accumulating
  the evidence an audit will want — it already does: the append-only
  audit log, structural tenancy, server-side entitlement gates, and
  Prompt 10's hardening list (structured logs, PII scrubbing, rate
  limiting, dependency audit) are SOC 2 readiness work under another
  name. Keep the receipts.

## Open items for counsel (consolidated)

The drafts flag these individually; collected here so nothing gets lost:

- [ ] **Form the legal entity.** No entity exists yet: the Terms name
  "Idle" as the operator, but until formation the counterparty to every
  contract — and the holder of every liability — is the founder
  personally. Formation precedes signing customers or taking revenue
  (it's upstream of the Stripe live-mode gate above). Entity *type* is a
  founder + counsel decision: an LLC is the lightweight default, but the
  roadmap includes a venture raise (docs/prompts.md, Prompt 9), and
  institutional investors typically expect a Delaware C-corp — decide
  before forming, not after. Once formed, the Terms, Privacy Policy, and
  disclosures must name the actual entity in the same PR.
- [ ] Governing law and venue for the Terms.
- [ ] Enforceability of the liability cap and warranty disclaimers.
- [ ] GDPR/CCPA mechanics for the Privacy Policy: legal bases,
  data-transfer mechanisms, whether a representative is required.
- [ ] Confirm the strictly-necessary-cookies reading (no consent banner).
- [ ] Confirm the regulatory framing in the "may NOT do" table —
  especially GLBA treatment of read-only bank data. The Plaid integration
  is built and running against the sandbox; this confirmation is the gate
  on flipping `PLAID_ENV` to production.

## PR checklist for marketing-facing changes

Any PR touching the landing page, pricing, README, `/disclosures`,
`docs/pitch.md`, or public copy generally:

- [ ] Every present-tense capability claim is live in the codebase.
- [ ] No claim conflicts with the "may NOT do" table above.
- [ ] "Simulated" / "demo" labels intact for anything not yet real.
- [ ] Required disclosures still rendered and accurate.
- [ ] If the PR upgrades a claim, this file is updated in the same PR.
