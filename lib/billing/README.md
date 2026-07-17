# billing

Subscription billing for organizations, backed by Stripe.

- `plans.ts` — the plan catalog: every tier, its price, and its entitlements,
  in one client-safe module. Server gates and the pricing page both render
  from this file, so what we sell and what we enforce cannot drift apart.
- `service.ts` — environment-free database functions (billing rows, applying
  subscription state from webhooks). Integration-tested like `lib/orgs`.
- `stripe.ts` / `server.ts` / `actions.ts` — server-only: the lazy Stripe
  client, per-request plan resolution, and the Checkout/portal server actions.
- `app/api/webhooks/stripe/route.ts` — the signature-verified webhook that is
  the *only* writer of subscription state. Checkout success pages never grant
  entitlements; the webhook does.

Ground rules:

- **Gates are server-side.** Every entitlement is enforced where the mutation
  or read actually happens (server actions, route handlers, server
  components). UI affordances mirror the gate; they are never the gate.
- **The demo is never gated.** The Meridian Robotics sandbox is the top of
  the funnel and stays free, card-less, and fully featured.
- **Plan changes are audited.** Upgrades and downgrades append `org` events
  to the same append-only audit log as everything else.
