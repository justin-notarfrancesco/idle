# Agent docs — start here

This directory is written for AI agents (and new humans) working on Idle.
It exists so you can find things fast and avoid the mistakes that waste
sessions. Everything here was verified against the code on 2026-07-19.

## Read in this order

1. **[state-of-play.md](state-of-play.md)** — what Idle is, what's shipped,
   what's in flight, and the known issues. Read this first every session.
2. **[nextjs-16.md](nextjs-16.md)** — ⚠️ this repo runs Next.js 16, which
   breaks APIs your training data likely predates (`proxy.ts` not
   `middleware.ts`, async `params`, Cache Components). Read before writing
   any `app/` or framework-adjacent code.
3. **[conventions.md](conventions.md)** — the hard rules. Violating these
   fails CI or violates a locked architectural decision.
4. **[codebase-map.md](codebase-map.md)** — where everything lives: route
   table, module map, "where do I change X" lookup.
5. **[testing.md](testing.md)** — the four test suites, coverage gates, and
   how CI runs them.
6. **[environment.md](environment.md)** — every env var, and how the app
   degrades when each is absent (it always degrades; it never crashes).
7. **[workflows.md](workflows.md)** — step-by-step recipes for common tasks
   (schema change, new route, copy change, new entitlement, …).

## The three documents that outrank everything here

- **[ARCHITECTURE.md](../../ARCHITECTURE.md)** — the locked decisions.
  Changing one requires updating that file in the same PR.
- **[docs/decisions.md](../decisions.md)** — ADR-1 … ADR-15, the reasoning
  behind each locked decision. Cite these when making tradeoffs.
- **[docs/compliance.md](../compliance.md)** — what Idle may not claim or do.
  Binding on every marketing-facing or product-claim change.

If anything in `docs/agents/` contradicts those three, those three win —
and fix the file here in the same PR.

## Non-negotiable product guardrails

Idle is a **fictional company** and a portfolio demo. The rates, the ledger math and the tests are real; the
company, customers and money are not. The Meridian Robotics environment is
the public demo — keep it, polish it, never delete it, never gate it.

1. **Never claim a simulated capability is live.** The demo ledger and
   simulated transfers stay labeled "demo"/"sandbox".
2. **Always say that Idle is fictional.** Every public page carries the
   shared notice from `components/fiction-notice.tsx`. Never write copy that
   implies a real business, real customers, fundraising or hiring.
3. **Nobody new can sign up or pay.** No sign-up, waitlist, invitation or
   checkout path may come back (ADR-15, `lib/closed-doors.test.ts`).
4. **Nothing in this repo moves real money**, and no code path may be added
   that could (see docs/compliance.md).

## Per-directory READMEs

Every `lib/*` module has its own README with a file-by-file table and the
invariants its tests enforce. They are accurate and worth reading before
editing that module:
[lib/money](../../lib/money/README.md) ·
[lib/rates](../../lib/rates/README.md) ·
[lib/ledger](../../lib/ledger/README.md) ·
[lib/analysis](../../lib/analysis/README.md) ·
[lib/db](../../lib/db/README.md) ·
[lib/orgs](../../lib/orgs/README.md) ·
[lib/billing](../../lib/billing/README.md) ·
[lib/bank](../../lib/bank/README.md) ·
[lib/observability](../../lib/observability/README.md) ·
[app](../../app/README.md) ·
[components](../../components/README.md)

## Roadmap

See [state-of-play.md](state-of-play.md). `docs/prompts.md` (local-only,
gitignored) is an old prompt pack written when Idle was framed as a real
company. It is **superseded**: do not follow its company, billing, fundraising
or marketing prompts.
