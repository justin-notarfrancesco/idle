# lib/rates

Server-only data layer for live rates. Components call one function:

```ts
import { getRatesBundle } from "@/lib/rates";
const rates = await getRatesBundle(); // RatesBundle
```

`getRatesBundle()` is cached (`"use cache"`, 6-hour revalidate with
stale-while-revalidate, tag `rates`), so callers — RSCs and the internal
`/api/rates` route — can hit it freely without adding upstream traffic.

## Sources

- **FRED** (`fred.ts`) — SOFR, EFFR, 3/6-month T-bill secondary market rates,
  30-year mortgage. Needs `FRED_API_KEY` (server-only). FRED reports missing
  observations as the literal `"."`; the client skips them explicitly.
- **Treasury** (`treasury.ts`) — no key. Bill auction results (4/8/13/17/26/52-
  week) from FiscalData `auctions_query`; the daily par yield curve from
  home.treasury.gov's CSV feed (the par curve is not a FiscalData dataset).

All responses are zod-validated (`schemas.ts`) and rates are normalized to
decimal percent strings via decimal.js at this boundary (ARCHITECTURE.md §1).

## Degradation

`snapshot.json` is a real captured bundle (see `capturedAt`). Any upstream
failure — or a missing `FRED_API_KEY` — degrades per value to the snapshot;
the bundle's `source` reports `"live"`, `"mixed"`, or `"snapshot"`. The app
works fully with no API key.

Every payload carries `asOf` (the data's own observation date — what the UI
shows) and the bundle carries `fetchedAt` (when it was pulled). They are
different things.
