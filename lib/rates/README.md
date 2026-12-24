# lib/rates

Data layer for real rates (server-only, except the pure `freshness.ts` and
`types.ts`). Two entry points:

```ts
import { getCurrentRatesBundle, getRatesBundle } from "@/lib/rates";
await getRatesBundle(); // static pages: cached, may be old when served
await getCurrentRatesBundle(); // per-request code: age-checked right now
```

`getRatesBundle()` is cached (`"use cache"`, 6-hour revalidate with
stale-while-revalidate, tag `rates`), so callers can hit it freely without
adding upstream traffic. `getCurrentRatesBundle()` reads the same cache but
re-judges freshness at request time and rebuilds a bundle older than a day.

**Why there are two.** `expire: 86_400` does not bound the age of a
prerendered page on Vercel: a page or route nobody has visited is served from
the build's copy first and refreshed after. In December 2026 `/api/rates` was
such a route and returned the 2026-10-09 deploy's bundle, labeled live. So
`/api/rates`, `/share`, `/api/og` and the workspace use the request-time read,
and static pages (landing, demo) are corrected in the browser by
`components/rates-provider.tsx`.

## Sources

- **FRED** (`fred.ts`) — SOFR, EFFR, 3/6-month T-bill secondary market rates,
  30-year mortgage. Needs `FRED_API_KEY` (server-only). FRED reports missing
  observations as the literal `"."`; the client skips them explicitly.
- **Treasury** (`treasury.ts`) — no key. Bill auction results (4/8/13/17/26/52-
  week) from FiscalData `auctions_query` *and* TreasuryDirect
  `TA_WS/securities/auctioned`; the daily par yield curve from
  home.treasury.gov's CSV feed (the par curve is not a FiscalData dataset).

FiscalData's results stopped at 2026-10-15 while its API kept answering 200,
so `newestPerTerm` takes the later auction for each term from either feed.
Nothing is derived. TreasuryDirect publishes the same facts under other names:

| `BillAuction` | FiscalData | TreasuryDirect |
| --- | --- | --- |
| `asOf` (auction date) | `auction_date` | `competitiveAuctionCloseDate` |
| `highRate` (discount) | `high_discnt_rate` | `highRate`, when `competitiveBidExpression` is `Rate` |
| `investmentRate` | `high_investment_rate` | `investmentRate` |

`treasury.test.ts` pins that mapping: the feeds agree on every auction they
both published, and `highRate` reproduces each published price exactly. A row
missing any field is skipped.

All responses are zod-validated (`schemas.ts`) and rates are normalized to
decimal percent strings via decimal.js at this boundary (ARCHITECTURE.md §1).

## Degradation

`snapshot.json` is a real captured bundle (see `capturedAt`). Any upstream
failure — or a missing `FRED_API_KEY` — degrades per value to the snapshot;
`fallbacks` lists which. The app works fully with no API key.

## Freshness

A successful request says nothing about the data's age, so `freshness.ts`
judges each value by its own `asOf` (New York calendar days):

| Value | Published | Limit |
| --- | --- | --- |
| SOFR, EFFR, 3/6-month bills, yield curve | business days | 7 days |
| Mortgage survey; 4/8/13/17/26-week auctions | weekly | 10 days |
| 52-week auction | every 4 weeks | 35 days |

`stale` lists the values past their limit. `source` is `"live"` only when
nothing is stale or a fallback, `"stale"` when everything upstream sent is
old, `"snapshot"` when everything is the snapshot, and `"mixed"` otherwise.
The UI marks each stale value "out of date" with its date.

Every payload carries `asOf` (the data's own observation date — what the UI
shows). The bundle carries `fetchedAt` (when it was pulled; the capture time
for a pure snapshot) and `assembledAt` (when it was built, which is what cache
age is measured from). They are different things.
