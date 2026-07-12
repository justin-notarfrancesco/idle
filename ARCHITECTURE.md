# Architecture

Idle is treasury automation for startups. What ships today is the public
interactive demo (sample company: Meridian Robotics): it consumes live public
rate data and simulates everything else — nothing here moves real money.

These decisions are locked. Changing one requires updating this file in the
same PR.

## 1. Money is integer cents (`bigint`), never floats

- Every monetary amount in the codebase is an integer number of cents,
  represented as `bigint`. No `number`, no floats, anywhere money flows.
- Rates and yields are **decimal strings** (e.g. `"4.33"`) end to end. They are
  parsed with [decimal.js](https://mikemcl.github.io/decimal.js/) **only at the
  edges** — inside `lib/rates` when ingesting API responses, and at the point
  where a rate is applied to a cent amount. Decimal values never leak into the
  ledger domain model.
- `lib/money` owns formatting and money arithmetic (allocation, rounding).
  Rounding policy is decided there, once, not at call sites.

## 2. Rate data is fetched server-side only

- FRED and Treasury FiscalData are called exclusively from the server (React
  Server Components / route handlers) and responses are cached there.
- The browser **never** calls FRED or Treasury directly. `FRED_API_KEY` is a
  server-only env var (no `NEXT_PUBLIC_` prefix) and must never appear in a
  client bundle.
- Clients live in `lib/rates`, one module per source.

## 3. App state

- **Server data** (rates, yields): React Server Components. No client-side
  data fetching for rate data.
- **Ledger simulation** (client-side, interactive): plain React state for
  local UI concerns, plus a small [Zustand](https://zustand.docs.pmnd.rs/)
  store for the shared simulation state.
- **No Redux.**

## Directory map

| Path          | Contents                                              |
| ------------- | ----------------------------------------------------- |
| `lib/money`   | Money math — integer cents as `bigint`                |
| `lib/rates`   | FRED / Treasury FiscalData clients (server-only)      |
| `lib/ledger`  | Domain model: accounts, positions, simulation         |
| `app`         | Next.js App Router routes                             |
| `components`  | Shared React components (`components/ui` = shadcn/ui) |
