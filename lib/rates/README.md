# lib/rates

Data clients for public rate sources:

- **FRED** (Federal Reserve Economic Data) — requires `FRED_API_KEY`, server-only.
- **Treasury FiscalData** — no key required.

All fetching happens server-side (RSC / route handlers) and is cached; the
browser never calls these APIs directly. Rates and yields are decimal strings,
parsed with decimal.js only at this boundary.
