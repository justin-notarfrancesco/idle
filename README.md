# Idle

A demo treasury dashboard for a fictional startup: see what idle cash could
earn across T-bills, money-market funds, and savings, using **live public rate
data** (FRED, Treasury FiscalData). Everything else is simulated — **nothing
here moves real money**. Built as a frontend/fintech engineering showcase.

Key architectural decisions (integer-cent `bigint` money, server-only rate
fetching, RSC-first state) are locked in [ARCHITECTURE.md](ARCHITECTURE.md).

## Stack

- [Next.js](https://nextjs.org) (App Router) + TypeScript (strict)
- Tailwind CSS + [shadcn/ui](https://ui.shadcn.com)
- Zustand for the ledger simulation store
- Vitest (unit) + Playwright (smoke e2e), run in GitHub Actions on every push
- Deployed on Vercel

## Getting started

```bash
pnpm install
cp .env.example .env.local   # then add your FRED API key (see below)
pnpm dev
```

Open <http://localhost:3000>.

### Getting a FRED API key

Rate data comes from [FRED](https://fred.stlouisfed.org) (Federal Reserve Bank
of St. Louis). Keys are free:

1. Create an account at <https://fredaccount.stlouisfed.org>.
2. Request a key at <https://fred.stlouisfed.org/docs/api/api_key.html>.
3. Put it in `.env.local` as `FRED_API_KEY=your_key_here`.

`FRED_API_KEY` is server-only and is never sent to the browser. Treasury
FiscalData needs no key.

## Scripts

| Command          | What it does                        |
| ---------------- | ----------------------------------- |
| `pnpm dev`       | Dev server                          |
| `pnpm build`     | Production build                    |
| `pnpm typecheck` | `tsc --noEmit`                      |
| `pnpm lint`      | ESLint                              |
| `pnpm test`      | Vitest unit tests                   |
| `pnpm test:e2e`  | Playwright smoke test (needs build) |

## Layout

Each directory below has a README describing what belongs in it.

```
lib/money    money math (integer cents, bigint)
lib/rates    FRED / Treasury data clients (server-only)
lib/ledger   simulated ledger domain model
app          routes (App Router)
components   shared components (components/ui = shadcn/ui)
```
