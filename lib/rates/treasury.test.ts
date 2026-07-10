import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TreasuryError,
  fetchParYieldCurve,
  fetchRecentBillAuctions,
  parseYieldCurveCsv,
} from "./treasury";
import { BILL_TERMS } from "./types";
import auctionsFixture from "./__fixtures__/treasury-bill-auctions.json";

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
