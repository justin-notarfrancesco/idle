/**
 * U.S. Treasury clients — no API key required.
 *
 * Three feeds, one module (they are the same publisher):
 * - Bill auction results: FiscalData `auctions_query`
 *   https://fiscaldata.treasury.gov/datasets/treasury-securities-auctions-data/
 * - Bill auction results again: TreasuryDirect `TA_WS/securities/auctioned`
 *   https://www.treasurydirect.gov/webapis/webapisecurities.htm
 *   FiscalData stopped publishing results in October 2026 while still
 *   answering 200, so both are read and the newer result wins per term.
 * - Daily par yield curve: home.treasury.gov daily rates CSV (the par curve
 *   is *not* a FiscalData dataset; this is Treasury's keyless feed for it)
 *   https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics
 */

import {
  fiscalAuctionsResponseSchema,
  isoDateSchema,
  normalizeRate,
  treasuryDirectResponseSchema,
} from "./schemas";
import { BILL_TERMS, type BillAuction, type BillTerm, type YieldCurve, type YieldCurvePoint } from "./types";

const AUCTIONS_URL =
  "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/auctions_query";

const TREASURY_DIRECT_URL = "https://www.treasurydirect.gov/TA_WS/securities/auctioned";

/** Look-back that always holds a 52-week result (every 4 weeks), holidays included. */
const TREASURY_DIRECT_DAYS = 45;

const YIELD_CURVE_CSV_BASE =
  "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv";

/** FiscalData writes the literal string "null" for fields with no value. */
const FISCAL_NULL = "null";

/** Treasury's spelling of each term we track (both feeds agree). */
const TERM_LABELS: Readonly<Record<string, BillTerm>> = {
  "4-Week": "4-week",
  "8-Week": "8-week",
  "13-Week": "13-week",
  "17-Week": "17-week",
  "26-Week": "26-week",
  "52-Week": "52-week",
};

/**
 * Rows to request: bills auction several times a week across all terms, so
 * this comfortably spans the 4-week cadence of the least frequent (52-week).
 */
const AUCTION_PAGE_SIZE = 80;

const REQUEST_TIMEOUT_MS = 10_000;

export class TreasuryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TreasuryError";
  }
}

export interface TreasuryClientOptions {
  /** Injectable for tests; defaults to global fetch. */
  readonly fetchImpl?: typeof fetch;
  /** Injectable clock for tests; defaults to `() => new Date()`. */
  readonly now?: () => Date;
}

/**
 * Most recent auction result for each tracked bill term, in {@link BILL_TERMS}
 * order. Announced-but-unresulted auctions (rate fields `"null"`) are skipped.
 */
export async function fetchRecentBillAuctions({
  fetchImpl = fetch,
  now = () => new Date(),
}: TreasuryClientOptions = {}): Promise<BillAuction[]> {
  const today = now().toISOString().slice(0, 10);
  const url = new URL(AUCTIONS_URL);
  url.searchParams.set(
    "fields",
    "cusip,security_type,security_term,auction_date,issue_date,maturity_date,high_discnt_rate,high_investment_rate",
  );
  url.searchParams.set("filter", `security_type:eq:Bill,auction_date:lte:${today}`);
  url.searchParams.set("sort", "-auction_date");
  url.searchParams.set("page[size]", String(AUCTION_PAGE_SIZE));

  const response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new TreasuryError(`FiscalData auctions: HTTP ${response.status}`);
  }
  const parsed = fiscalAuctionsResponseSchema.parse(await response.json());

  // Rows arrive newest-first, so the first result per term is the latest.
  const latestByTerm = new Map<BillTerm, BillAuction>();
  for (const row of parsed.data) {
    const term = TERM_LABELS[row.security_term];
    if (
      term === undefined ||
      latestByTerm.has(term) ||
      row.high_discnt_rate === FISCAL_NULL ||
      row.high_investment_rate === FISCAL_NULL
    ) {
      continue;
    }
    latestByTerm.set(term, {
      term,
      cusip: row.cusip,
      asOf: row.auction_date,
      issueDate: row.issue_date,
      maturityDate: row.maturity_date,
      highRate: normalizeRate(row.high_discnt_rate),
      investmentRate: normalizeRate(row.high_investment_rate),
    });
  }

  const auctions = BILL_TERMS.flatMap((term) => latestByTerm.get(term) ?? []);
  if (auctions.length === 0) {
    throw new TreasuryError("FiscalData auctions: no resulted bill auctions in response");
  }
  return auctions;
}

/**
 * The same results from TreasuryDirect. A row is used only when it carries
 * every field: nothing is derived, and an issue date never stands in for a
 * missing auction date. Field mapping is pinned against FiscalData's own
 * figures for the same auctions in treasury.test.ts.
 */
export async function fetchTreasuryDirectBillAuctions({
  fetchImpl = fetch,
  now = () => new Date(),
}: TreasuryClientOptions = {}): Promise<BillAuction[]> {
  const today = now().toISOString().slice(0, 10);
  const url = new URL(TREASURY_DIRECT_URL);
  url.searchParams.set("format", "json");
  url.searchParams.set("type", "Bill");
  url.searchParams.set("days", String(TREASURY_DIRECT_DAYS));

  const response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new TreasuryError(`TreasuryDirect auctions: HTTP ${response.status}`);
  }

  const auctions: BillAuction[] = [];
  for (const row of treasuryDirectResponseSchema.parse(await response.json())) {
    const term = TERM_LABELS[row.securityTerm];
    if (
      term === undefined ||
      row.type !== "Bill" ||
      row.cashManagementBill === "Yes" ||
      row.competitiveBidExpression !== "Rate" ||
      !row.competitiveAuctionCloseDate ||
      !row.issueDate ||
      !row.maturityDate ||
      !row.highRate ||
      !row.investmentRate
    ) {
      continue;
    }
    const asOf = calendarDate(row.competitiveAuctionCloseDate);
    if (asOf > today) continue;
    auctions.push({
      term,
      cusip: row.cusip,
      asOf,
      issueDate: calendarDate(row.issueDate),
      maturityDate: calendarDate(row.maturityDate),
      highRate: normalizeRate(row.highRate),
      investmentRate: normalizeRate(row.investmentRate),
    });
  }
  const latest = newestPerTerm(auctions);
  if (latest.length === 0) {
    throw new TreasuryError("TreasuryDirect auctions: no resulted bill auctions in response");
  }
  return latest;
}

/** `"2026-12-21T00:00:00"` → `"2026-12-21"`. */
function calendarDate(value: string): string {
  return isoDateSchema.parse(value.slice(0, 10));
}

/**
 * The newest auction for each term across any number of sources, in
 * {@link BILL_TERMS} order. On a tie the earlier list wins.
 */
export function newestPerTerm(...sources: readonly (readonly BillAuction[])[]): BillAuction[] {
  const latest = new Map<BillTerm, BillAuction>();
  for (const auction of sources.flat()) {
    const current = latest.get(auction.term);
    if (current === undefined || auction.asOf > current.asOf) {
      latest.set(auction.term, auction);
    }
  }
  return BILL_TERMS.flatMap((term) => latest.get(term) ?? []);
}

/**
 * The most recent daily par yield curve. Tries the current year's CSV and
 * falls back one year (the current file is empty until the first business
 * day of January).
 */
export async function fetchParYieldCurve({
  fetchImpl = fetch,
  now = () => new Date(),
}: TreasuryClientOptions = {}): Promise<YieldCurve> {
  const year = now().getUTCFullYear();
  const curve =
    (await fetchYearCurve(year, fetchImpl)) ?? (await fetchYearCurve(year - 1, fetchImpl));
  if (curve === null) {
    throw new TreasuryError(`Par yield curve: no data for ${year} or ${year - 1}`);
  }
  return curve;
}

async function fetchYearCurve(year: number, fetchImpl: typeof fetch): Promise<YieldCurve | null> {
  const url = new URL(`${YIELD_CURVE_CSV_BASE}/${year}/all`);
  url.searchParams.set("type", "daily_treasury_yield_curve");
  url.searchParams.set("field_tdr_date_value", String(year));
  url.searchParams.set("_format", "csv");

  const response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new TreasuryError(`Par yield curve ${year}: HTTP ${response.status}`);
  }
  return parseYieldCurveCsv(await response.text());
}

/**
 * Parse Treasury's yield curve CSV and return the newest row (the feed is
 * sorted newest-first), or `null` when the file has no data rows yet.
 *
 * Cells in this feed never contain commas, so splitting on `,` and stripping
 * quotes is sufficient — this is not a general CSV parser.
 */
export function parseYieldCurveCsv(csv: string): YieldCurve | null {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) {
    return null;
  }
  const header = splitCsvLine(lines[0]);
  const latest = splitCsvLine(lines[1]);
  if (header[0] !== "Date") {
    throw new TreasuryError(`Par yield curve: unexpected CSV header ${JSON.stringify(lines[0])}`);
  }

  const dateMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(latest[0]);
  if (dateMatch === null) {
    throw new TreasuryError(`Par yield curve: unexpected date ${JSON.stringify(latest[0])}`);
  }
  const [, month, day, fullYear] = dateMatch;

  const points: YieldCurvePoint[] = [];
  for (let i = 1; i < header.length; i += 1) {
    const cell = latest[i];
    // Discontinued or not-yet-published maturities appear as empty cells.
    if (cell !== undefined && cell !== "") {
      points.push({ maturity: maturityLabel(header[i]), rate: normalizeRate(cell) });
    }
  }
  return { asOf: `${fullYear}-${month}-${day}`, points };
}

function splitCsvLine(line: string): string[] {
  return line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
}

/** `"1 Mo"`/`"1.5 Month"` → `"1M"`/`"1.5M"`, `"10 Yr"` → `"10Y"`. */
function maturityLabel(headerName: string): string {
  const match = /^(\d+(?:\.\d+)?) (Mo(?:nth)?|Yr)$/.exec(headerName);
  if (match === null) {
    throw new TreasuryError(`Par yield curve: unexpected maturity column ${JSON.stringify(headerName)}`);
  }
  return `${match[1]}${match[2].startsWith("Mo") ? "M" : "Y"}`;
}
