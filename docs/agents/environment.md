# Environment variables and degradation

Design rule: **the app never crashes on a missing env var — it degrades and
says so.** `pnpm install && pnpm dev` with zero keys gives a fully working
demo. Full annotated reference: [.env.example](../../.env.example).

## Variable reference

All server-only unless marked. None are required to build or run.

| Variable | Used by | When absent |
| --- | --- | --- |
| `FRED_API_KEY` | `lib/rates/fred.ts` | FRED figures serve from the checked-in snapshot (`lib/rates/snapshot.json`); bundle `source` becomes `mixed`/`snapshot`; banner + per-figure "as of" dates say so. Treasury data needs no key and stays live. |
| `DATABASE_URL` | `lib/db/index.ts`, `lib/ledger/server.ts` | Workspace persistence unavailable; demo unaffected. Use Neon **pooled** (`-pooler`) string in serverless. |
| `TEST_DATABASE_URL` | `pnpm test:db` only | Integration suite can't run. Deliberately separate from `DATABASE_URL` so tests can never hit the app DB. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (public) + `CLERK_SECRET_KEY` | `proxy.ts`, auth surfaces | Dev: Clerk "keyless mode" (prints a claim URL; strips query params on cold loads — breaks `/share` e2e). Prod: auth surfaces unconfigured. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_GROWTH_MONTHLY` | `lib/billing/stripe.ts`, webhook route | Billing surfaces say "unconfigured"; every org is on free Starter. **Test-mode keys only** until the compliance gate clears (docs/compliance.md). |
| `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` | `lib/bank/plaid.ts` | Bank surfaces say connections are unconfigured. `PLAID_ENV=sandbox` until counsel clears production; the workspace shows a "Sandbox" badge whenever env ≠ production. |
| `PLAID_TOKEN_ENC_KEY` | `lib/bank/crypto.ts` | Bank connections can't be stored. 32 bytes base64 (`openssl rand -base64 32`). **Rotating it strands existing connections** — treat like a DB credential. |
| `PLAID_WEBHOOK_URL` | `lib/bank` | Optional override; defaults to request host in prod; unset locally (Plaid can't reach localhost). |
| `UPSTASH_REDIS_REST_URL`/`_TOKEN` (or Marketplace `KV_REST_API_URL`/`_TOKEN`) | `lib/observability/rate-limit.ts` | Rate limiting **fails open** with a log line. The brake's outage must never be the product's. |

## CI / GitHub secrets

| Secret | Job |
| --- | --- |
| `NEON_API_KEY`, `NEON_PROJECT_ID` | `ledger-db` job — Neon branch per PR; job self-skips without them |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | e2e job (Clerk **development** instance keys) |

## Third-party services

| Service | Role | Console-side state that matters |
| --- | --- | --- |
| Vercel | Hosting, analytics, speed insights, observability logs | Prod URL `idle-woad.vercel.app` (custom domain is a roadmap item) |
| Clerk | Identity + waitlist (PII holder) | Waitlist *mode* is a dashboard toggle (see state-of-play); invites ride Clerk email |
| Neon | Postgres (app DB + CI branches) | Migrations applied via `pnpm db:migrate` |
| Stripe | Subscriptions (test mode) | Webhook endpoint → `/api/webhooks/stripe`; Growth price id must match `lib/billing/plans.ts` |
| Plaid | Read-only bank data (sandbox) | Webhook → `/api/webhooks/plaid`; redirect URIs tied to domain |
| Upstash | Redis for rate limits | Provisioned via Vercel Marketplace |
| FRED / Treasury FiscalData | Rate data (free public APIs) | FRED key optional; Treasury keyless |

## Local dev quickstart

```bash
pnpm install
pnpm dev          # http://localhost:3000 — demo fully works, zero keys
```

Local webhooks: `stripe listen --forward-to
localhost:3000/api/webhooks/stripe` prints a `STRIPE_WEBHOOK_SECRET`.
Env syncing with Vercel: `vercel env pull` (integrations provisioned via
`vercel integration add <neon|clerk|...>`).
