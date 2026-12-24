# billing

Subscription billing for organizations, backed by Stripe in test mode. Idle is
a fictional company: plans are illustrative, there is no Checkout, and nobody
new can pay (ADR-15). This module still serves organizations that already have
a test subscription.

- `plans.ts` — the plan catalog: every tier, its price, and its entitlements,
  in one client-safe module. Server gates and the pricing page both render
  from this file, so the copy and the enforcement cannot drift apart.
- `service.ts` — environment-free database functions (billing rows, applying
  subscription state from webhooks). Integration-tested like `lib/orgs`.
- `stripe.ts` / `server.ts` / `actions.ts` — server-only: the lazy Stripe
  client, per-request plan resolution, and the customer-portal server action.
- `app/api/webhooks/stripe/route.ts` — the signature-verified webhook that is
  the *only* writer of subscription state. Nothing else grants
  entitlements.

Ground rules:

- **Gates are server-side.** Every entitlement is enforced where the mutation
  or read actually happens (server actions, route handlers, server
  components). UI affordances mirror the gate; they are never the gate.
- **The demo is never gated.** The Meridian Robotics sandbox stays free,
  card-less, and fully featured.
- **Plan changes are audited.** Upgrades and downgrades append `org` events
  to the same append-only audit log as everything else.
