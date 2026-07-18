# lib/observability

Production hardening's shared plumbing (ADR-14): structured logging, PII
scrubbing, and rate limiting. Everything here is environment-tolerant — with
no Redis and no extra keys the app behaves exactly as before, and each
capability switches on when its environment arrives.

- `scrub.ts` — pure redaction: sensitive key names wholesale, plus pattern
  sweeps (emails, JWTs, Stripe/Plaid tokens, connection strings, long digit
  runs) over every string. Unit-tested; the logger routes everything
  through it.
- `logger.ts` — `logEvent(level, event, fields)` emits one scrubbed JSON
  line per event. Vercel's log pipeline is the collector; event names are
  the query keys, lowercase snake_case, stable.
- `rate-limit.ts` — `checkRateLimit(rule, subject)`: sliding-window limits
  per abuse surface over Upstash Redis (`UPSTASH_REDIS_REST_*` or the
  Marketplace's `KV_REST_API_*`). Fail-open by design: the brake's outage
  must not become the product's outage. Authorization never lives here.

Server errors reach the same logger through `instrumentation.ts` at the repo
root (`onRequestError`), so unhandled failures in renders, route handlers,
and server actions land as scrubbed `request_error` events.
