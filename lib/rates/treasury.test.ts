import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TreasuryError,
  fetchParYieldCurve,
  fetchRecentBillAuctions,
  fetchTreasuryDirectBillAuctions,
  newestPerTerm,
  parseYieldCurveCsv,
} from "./treasury";
import { BILL_TERMS, type BillAuction } from "./types";
import { thirteenWeekBillYield } from "@/lib/analysis";
import auctionsFixture from "./__fixtures__/treasury-bill-auctions.json";
import staleFiscalFixture from "./__fixtures__/treasury-bill-auctions-stale-2026-12.json";
import treasuryDirectFixture from "./__fixtures__/treasurydirect-bill-auctions-2026-12.json";

// Real FiscalData auctions_query response captured 2026-07-09. Its first row
// is a genuine announced-only auction whose rate fields are the literal
// string "null"; the rest are resulted auctions, newest first.
const curveCsv = readFileSync(
  new URL("./__fixtures__/treasury-par-yield-curve.csv", import.meta.url),
  "utf-8",
);

const NOW = () => new Date("2026-07-09T12:00:00Z");

describe("fetchRecentBillAuctions", () => {
  const respond = (body: unknown): typeof fetch =>
    async () => new Response(JSON.stringify(body), { status: 200 });

  it("returns the latest resulted auction per tracked term, in term order", async () => {
    const auctions = await fetchRecentBillAuctions({
      fetchImpl: respond(auctionsFixture),
      now: NOW,
    });

    expect(auctions.map((a) => a.term)).toEqual([...BILL_TERMS]);
    const thirteenWeek = auctions.find((a) => a.term === "13-week");
    expect(thirteenWeek).toEqual({
      term: "13-week",
      cusip: "912797UJ4",
      asOf: "2026-07-06",
      issueDate: "2026-07-09",
      maturityDate: "2026-10-08",
      highRate: "3.735",
      investmentRate: "3.823",
    });
  });

  it('skips announced-only rows whose rates are the literal "null"', async () => {
    const nullRow = auctionsFixture.data[0];
    expect(nullRow.high_investment_rate).toBe("null");

    const auctions = await fetchRecentBillAuctions({
      fetchImpl: respond(auctionsFixture),
      now: NOW,
    });
    expect(auctions.some((a) => a.cusip === nullRow.cusip && a.asOf === nullRow.auction_date)).toBe(
      false,
    );
  });

  it("filters the query to auctions on or before today", async () => {
    let requested: URL | undefined;
    const fetchImpl: typeof fetch = async (input) => {
      requested = new URL(input instanceof Request ? input.url : String(input));
      return new Response(JSON.stringify(auctionsFixture), { status: 200 });
    };

    await fetchRecentBillAuctions({ fetchImpl, now: NOW });
    expect(requested?.searchParams.get("filter")).toBe(
      "security_type:eq:Bill,auction_date:lte:2026-07-09",
    );
  });

  it("throws on HTTP errors", async () => {
    const fetchImpl: typeof fetch = async () => new Response("down", { status: 503 });
    await expect(fetchRecentBillAuctions({ fetchImpl, now: NOW })).rejects.toThrow(TreasuryError);
  });

  it("throws when no resulted auctions are present", async () => {
    const onlyNulls = { data: [auctionsFixture.data[0]] };
    await expect(
      fetchRecentBillAuctions({ fetchImpl: respond(onlyNulls), now: NOW }),
    ).rejects.toThrow(TreasuryError);
  });
});

// Real responses from both feeds captured 2026-12-24 (TreasuryDirect trimmed
// to the fields we read plus price and day count), when FiscalData's newest
// result was ten weeks old and TreasuryDirect's was from the day before.
describe("fetchTreasuryDirectBillAuctions", () => {
  const DEC_24 = () => new Date("2026-12-24T12:00:00Z");
  const respond = (body: unknown): typeof fetch =>
    async () => new Response(JSON.stringify(body), { status: 200 });
  const row = treasuryDirectFixture.find(
    (r) => r.cusip === "912797WL7" && r.issueDate.startsWith("2026-12-24"),
  )!;

  it("maps the newest result per term, with the auction date as asOf", async () => {
    const auctions = await fetchTreasuryDirectBillAuctions({
      fetchImpl: respond(treasuryDirectFixture),
      now: DEC_24,
    });
    expect(auctions.map((a) => a.term)).toEqual([...BILL_TERMS]);
    expect(auctions.find((a) => a.term === "13-week")).toEqual({
      term: "13-week",
      cusip: "912797WL7",
      asOf: "2026-12-21",
      issueDate: "2026-12-24",
      maturityDate: "2027-03-25",
      highRate: "4.345",
      investmentRate: "4.454",
    });
    // The yield the UI derives reproduces the one Treasury published.
    expect(thirteenWeekBillYield(auctions).beyPct).toBe("4.454");
  });

  it("agrees with FiscalData on every auction both feeds published", () => {
    const direct = new Map(
      treasuryDirectFixture.map((r) => [`${r.cusip} ${r.issueDate.slice(0, 10)}`, r]),
    );
    const shared = staleFiscalFixture.data.flatMap((fiscal) => {
      const match = direct.get(`${fiscal.cusip} ${fiscal.issue_date}`);
      return match !== undefined && fiscal.high_discnt_rate !== "null" ? [[fiscal, match] as const] : [];
    });
    expect(shared.length).toBeGreaterThanOrEqual(10);
    for (const [fiscal, match] of shared) {
      expect(match.securityTerm).toBe(fiscal.security_term);
      expect(match.competitiveAuctionCloseDate.slice(0, 10)).toBe(fiscal.auction_date);
      expect(match.highRate).toBe(fiscal.high_discnt_rate.slice(0, 5));
      expect(match.investmentRate).toBe(fiscal.high_investment_rate.slice(0, 5));
    }
  });

  it("highRate is the bank-discount rate: it reproduces every published price", () => {
    for (const r of treasuryDirectFixture) {
      // price = 100 − rate × days / 360, in exact micro-dollars per $100.
      const milliPct = BigInt(r.highRate.replace(".", ""));
      const discount = milliPct * BigInt(r.daysIssueToMaturity) * 1000n;
      const micros = (100_000_000n * 360n - discount + 180n) / 360n;
      expect(micros).toBe(BigInt(r.highPrice.replace(".", "")));
    }
  });

  it("skips rows with any missing field instead of filling the gap", async () => {
    const older = treasuryDirectFixture.find(
      (r) => r.securityTerm === "13-Week" && r.issueDate.startsWith("2026-12-17"),
    )!;
    for (const gap of [
      { highRate: "" },
      { investmentRate: null },
      { competitiveAuctionCloseDate: "" },
      { issueDate: null },
      { maturityDate: "" },
      { competitiveBidExpression: "Discount Margin" },
      { cashManagementBill: "Yes" },
      { type: "Note" },
      { securityTerm: "6-Week" },
      { competitiveAuctionCloseDate: "2026-12-28T00:00:00" }, // not held yet
    ]) {
      const [auction] = await fetchTreasuryDirectBillAuctions({
        fetchImpl: respond([{ ...row, ...gap }, older]),
        now: DEC_24,
      });
      expect(auction.cusip).toBe(older.cusip);
    }
  });

  it("throws on HTTP errors and when nothing has resulted", async () => {
    const down: typeof fetch = async () => new Response("down", { status: 503 });
    await expect(
      fetchTreasuryDirectBillAuctions({ fetchImpl: down, now: DEC_24 }),
    ).rejects.toThrow(TreasuryError);
    await expect(
      fetchTreasuryDirectBillAuctions({ fetchImpl: respond([]), now: DEC_24 }),
    ).rejects.toThrow(TreasuryError);
  });
});

describe("newestPerTerm", () => {
  const auction = (term: BillAuction["term"], asOf: string, cusip: string): BillAuction => ({
    term,
    cusip,
    asOf,
    issueDate: asOf,
    maturityDate: asOf,
    highRate: "4",
    investmentRate: "4.1",
  });

  it("chooses per term, not per source, and keeps the first on a tie", () => {
    const a = [auction("26-week", "2026-12-21", "A26"), auction("4-week", "2026-12-10", "A4"), auction("8-week", "2026-12-17", "A8")];
    const b = [auction("4-week", "2026-12-17", "B4"), auction("26-week", "2026-12-14", "B26"), auction("8-week", "2026-12-17", "B8")];
    expect(newestPerTerm(a, b).map((x) => x.cusip)).toEqual(["B4", "A8", "A26"]);
  });
});

describe("parseYieldCurveCsv", () => {
  it("parses the recorded feed: newest row, ISO asOf, normalized maturities", () => {
    const curve = parseYieldCurveCsv(curveCsv);

    expect(curve?.asOf).toBe("2026-07-08");
    expect(curve?.points).toContainEqual({ maturity: "3M", rate: "3.87" });
    expect(curve?.points).toContainEqual({ maturity: "1.5M", rate: "3.74" });
    expect(curve?.points).toContainEqual({ maturity: "30Y", rate: "5.06" });
    expect(curve?.points).toHaveLength(14);
  });

  it("returns null for a header-only file (new year before first business day)", () => {
    expect(parseYieldCurveCsv(curveCsv.split("\n")[0])).toBeNull();
  });

  it("skips empty cells for discontinued maturities", () => {
    const csv = 'Date,"1 Mo","2 Mo"\n07/08/2026,3.67,';
    expect(parseYieldCurveCsv(csv)?.points).toEqual([{ maturity: "1M", rate: "3.67" }]);
  });

  it("rejects unexpected headers, dates, and maturity columns", () => {
    expect(() => parseYieldCurveCsv("Nope,1 Mo\n07/08/2026,3.67")).toThrow(TreasuryError);
    expect(() => parseYieldCurveCsv('Date,"1 Mo"\n2026-07-08,3.67')).toThrow(TreasuryError);
    expect(() => parseYieldCurveCsv('Date,"1 Fortnight"\n07/08/2026,3.67')).toThrow(TreasuryError);
  });
});

describe("fetchParYieldCurve", () => {
  it("fetches the current year's CSV", async () => {
    const requested: URL[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      requested.push(new URL(input instanceof Request ? input.url : String(input)));
      return new Response(curveCsv, { status: 200 });
    };

    const curve = await fetchParYieldCurve({ fetchImpl, now: NOW });
    expect(curve.asOf).toBe("2026-07-08");
    expect(requested[0].pathname).toContain("/2026/all");
  });

  it("falls back to the previous year when the current file is empty", async () => {
    const header = curveCsv.split("\n")[0];
    const fetchImpl: typeof fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      return new Response(url.pathname.includes("/2026/") ? header : curveCsv, { status: 200 });
    };

    const curve = await fetchParYieldCurve({ fetchImpl, now: NOW });
    expect(curve.asOf).toBe("2026-07-08");
  });

  it("throws when both years are empty", async () => {
    const header = curveCsv.split("\n")[0];
    const fetchImpl: typeof fetch = async () => new Response(header, { status: 200 });
    await expect(fetchParYieldCurve({ fetchImpl, now: NOW })).rejects.toThrow(TreasuryError);
  });
});
