# Claim and safety rules

> Idle is a fictional company and a portfolio demo.
> No lawyer has reviewed this file and it is not legal advice.

The company is made up, but the website is real and strangers read it. This file
is the source of truth for what the site may say and do, so nobody mistakes the
demo for a financial service or hands it money or personal data. **A PR that
changes a claim must be covered by this file or update it.**

## What Idle is

- A **fictional company**. The rates are real; the company, customers and money
  are not.
- A **working software demo**: an interactive treasury product on simulated
  data, plus a sign-in-only workspace for accounts that already exist.
- A **consumer of public market data** (FRED, U.S. Treasury FiscalData,
  TreasuryDirect, treasury.gov), fetched server-side and displayed with
  per-figure "as of" dates.

## What must stay true

| Rule | How it is enforced |
| --- | --- |
| Every public page says Idle is fictional | One shared notice (`components/fiction-notice.tsx`), checked by `e2e/fiction.spec.ts` |
| Nobody new can create an account or join a list | `/waitlist` and `/sign-up` redirect to the demo; no invitation is ever sent (`lib/closed-doors.test.ts`); Clerk's sign-up mode is Restricted (dashboard) |
| Nobody can pay | No Checkout code path; Stripe stays in test mode |
| No real bank data | `PLAID_ENV=sandbox`, labeled in-product |
| No money moves and no securities are bought | No code path exists; transfers and T-bill purchases are simulated |
| The demo is open to everyone | No account, card or plan check on any demo route |

## What Idle is NOT (and must never claim to be)

- **Not a bank** or credit union. Idle holds no deposits.
- **Not a broker-dealer.** Idle does not buy, sell, or effect transactions
  in securities — including T-bills — for anyone.
- **Not an investment adviser.** It gives no personalized investment advice.
- **Not a money transmitter or custodian.** It does not hold, move, or take
  custody of anyone's funds or securities.
- **Not a business raising money, hiring or taking customers.**
- **Not affiliated with or endorsed by** the Federal Reserve Bank of
  St. Louis (FRED), the U.S. Department of the Treasury, or any institution
  whose public data it consumes or whose name appears in the product.

## Required disclosures

These must appear on the disclosures page (`/disclosures`) and stay accurate:

- **Idle is a fictional company.**
- **Not FDIC insured.** Treasury securities are backed by the U.S. government
  but are **not bank deposits, not FDIC insured**, and can lose value if sold
  before maturity.
- **Not SIPC protected.**
- **Not investment, legal, tax, or accounting advice.** All figures are
  educational math on public data.
- **The demo is simulated**, and labeled so wherever it appears.
- **Market data is third-party public data**, displayed with its own "as of"
  dates. It may be delayed, out of date, or replaced by a checked-in snapshot,
  and the UI says which.
- **No affiliation or endorsement** by any data source or institution named.

## Claim rules for every public page

1. **Say it is fictional**, with the shared notice.
2. **Present tense = built.** A capability may be described as working only if
   the code does it. The pricing page encodes this as `live` / `not_built` in
   `lib/billing/plans.ts`.
3. **Keep the "simulated", "demo" and "sandbox" labels.**
4. **Keep the real parts described as real**: the rates, the money and yield
   math, the ledger rules and the tests.
5. **No real-business language**: customers, investors, early access, founding
   team, "talk to sales", roadmap promises.
6. **No regulated-status vocabulary**: "bank," "insured," "guaranteed,"
   "advisor," "brokerage," or "we invest your cash" to describe Idle.
7. **Yield math is descriptive, never promissory.** "At today's published
   rates, $X of idle cash forgoes ~$Y a year" is fine; "earn $Y with Idle"
   is not.
8. **No superlatives about safety or returns** ("risk-free," "safe as cash"),
   and no security attestations such as SOC 2, which Idle does not have.

## Data the site handles (the Privacy Policy must match)

- **Everyone:** Vercel hosting logs, Web Analytics (cookieless, query strings
  stripped, three demo events) and Speed Insights (cookieless, full page
  address, which on `/share` includes the balance).
- **The demo ledger** lives in the visitor's `localStorage`. It is not sent
  anywhere.
- **Existing accounts (Clerk):** name, email and credentials. No new ones.
- **Existing workspaces (Neon Postgres):** organizations, members, invitations,
  the ledger, and the append-only audit log. Audit events store the client IP
  and a *coarse* browser/OS family (e.g. "Chrome on macOS"), never full
  user-agent strings.
- **Existing test subscriptions (Stripe):** customer and subscription ids and
  status. Never card numbers.
- **Sandbox bank connections (Plaid + Neon):** institution and account names,
  masks, balances and transactions, all made up by Plaid's sandbox. Access
  tokens are stored only as AES-256-GCM ciphertext, are never logged, and are
  wiped on revocation or disconnect.
- **Cookies:** only those Clerk needs for sign-in. Do not add non-essential
  cookies without adding consent in the same PR.

## PR checklist for public copy

- [ ] The page carries the fictional-company notice.
- [ ] Nothing asks for an email address, a card, or money.
- [ ] Every present-tense capability claim is true of the code.
- [ ] "Simulated" / "demo" labels are intact.
- [ ] Required disclosures are still rendered and accurate.
- [ ] The Privacy Policy still matches the data section above.
