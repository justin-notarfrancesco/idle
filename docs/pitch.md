# Idle — sample investor memo (fictional)

> **Idle is a made-up company.** The rates are real; the money isn't. **Nothing is being
> raised and nothing is for sale.** This memo shows how such a company might
> describe itself. Do not send it to anyone as a real pitch.

## Problem (real)

Startups raise cash and park it. Checking earns roughly nothing while
13-week T-bills pay real yield, so a treasury of a few million dollars
quietly forgoes tens of thousands of dollars a year. Founders don't fix this
because the fix looks like a bank's treasury desk: brokerage accounts,
ladders, settlement calendars, approval controls.

## What exists in this repo (real)

- **The interactive demo** — a sample company (Meridian Robotics) on current
  SOFR, fed funds, T-bill auction and yield-curve data, with a deterministic
  simulated ledger, the transfer state machine with dual approval and cutoff
  rules, the T-bill ladder planner, and the yield-lost counter. Open to
  everyone, no account.
- **Workspaces** — organizations with roles, a persistent tenant-scoped
  Postgres ledger, and an append-only audit log, for accounts that already
  exist. New accounts are closed.
- **Read-only bank connections** — Plaid's sandbox only.
- **Billing code** — Stripe test mode, with no checkout.

## What does not exist

- A company, a legal entity, a team beyond the author, customers or revenue.
- Any way to move money or buy T-bills. Both are simulated in the demo.
- Any plan to add them.

## Model (illustrative)

The prices on the pricing page (Starter free, Growth $49/mo, Scale custom) show
what a company like this might charge. None can be bought.

## Traction

None, because there is no company. The former waitlist had 0 entries when it
closed on 2026-12-24.

## Ask

None.
