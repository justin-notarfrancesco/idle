<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices. A distilled repo-specific summary lives in `docs/agents/nextjs-16.md` (async `params`/`cookies`, `proxy.ts` not `middleware.ts`, Cache Components).
<!-- END:nextjs-agent-rules -->

# Agent guide

Idle is a **fictional company** and a portfolio demo. The rates, the ledger math and the tests are real; the
company, customers and money are not. Every public page must keep saying so
(`components/fiction-notice.tsx`), and nobody new may sign up or pay
(ADR-15). The Meridian Robotics environment is the public demo — keep it,
never gate it, never delete it. Never present a simulated capability as
live; never remove a "demo" or "sandbox" label. Nothing in this repo moves real money, and no code path may be added
that could (docs/compliance.md).

**Start at [docs/agents/README.md](docs/agents/README.md)** — the index of
agent docs, with a read-first order. Quick pointers:

- [docs/agents/state-of-play.md](docs/agents/state-of-play.md) — what's
  shipped, in flight, and known-broken. Read at session start.
- [docs/agents/conventions.md](docs/agents/conventions.md) — the hard rules
  (bigint cents, append-only tables, server-side gates, token discipline).
- [docs/agents/codebase-map.md](docs/agents/codebase-map.md) — route table,
  module map, "where do I change X".
- [docs/agents/testing.md](docs/agents/testing.md) — suites, coverage
  gates, CI. Run `pnpm typecheck && pnpm lint && pnpm test` before calling
  anything done.
- [docs/agents/environment.md](docs/agents/environment.md) — env vars and
  how everything degrades without them (zero keys = working demo).
- [docs/agents/workflows.md](docs/agents/workflows.md) — recipes (schema
  migration, new route, copy change, entitlement, …).

Locked decisions live in [ARCHITECTURE.md](ARCHITECTURE.md) (changing one
requires updating that file in the same PR); the reasoning is in
[docs/decisions.md](docs/decisions.md); marketing-claim rules are in
[docs/compliance.md](docs/compliance.md). Every `lib/*` directory has an
accurate README with per-file tables and invariants.
