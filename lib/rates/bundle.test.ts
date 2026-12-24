import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assembleRatesBundle } from "./bundle";
import { normalizeRate, snapshotSchema } from "./schemas";
import { loadSnapshot } from "./snapshot";
import { BILL_TERMS } from "./types";
import snapshotJson from "./snapshot.json";
import sofrFixture from "./__fixtures__/fred-sofr-observations.json";
import auctionsFixture from "./__fixtures__/treasury-bill-auctions.json";
import staleFiscalFixture from "./__fixtures__/treasury-bill-auctions-stale-2026-12.json";
import treasuryDirectFixture from "./__fixtures__/treasurydirect-bill-auctions-2026-12.json";

const curveCsv = readFileSync(
  new URL("./__fixtures__/treasury-par-yield-curve.csv", import.meta.url),
  "utf-8",
);

const NOW = () => new Date("2026-07-09T12:00:00.000Z");

/** Stub fetch that routes by upstream host, like the real bundle assembly. */
const routedFetch: typeof fetch = async (input) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === "api.stlouisfed.org") {
    return new Response(JSON.stringify(sofrFixture), { status: 200 });
  }
  if (url.hostname === "api.fiscaldata.treasury.gov") {
    return new Response(JSON.stringify(auctionsFixture), { status: 200 });
  }
  if (url.hostname === "home.treasury.gov") {
    return new Response(curveCsv, { status: 200 });
  }
  if (url.hostname === "www.treasurydirect.gov") {
    return new Response("down", { status: 503 });
  }
  throw new Error(`unexpected host ${url.hostname}`);
};

const failingFetch: typeof fetch = async () => {
  throw new Error("network down");
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("snapshot", () => {
  it("snapshot.json passes the bundle schema", () => {
    expect(() => snapshotSchema.parse(snapshotJson)).not.toThrow();
  });

  it("covers every tracked bill term with normalized rates", () => {
    const { data } = loadSnapshot();
    expect(data.auctions.map((a) => a.term)).toEqual([...BILL_TERMS]);
    for (const auction of data.auctions) {
      expect(auction.investmentRate).toBe(normalizeRate(auction.investmentRate));
    }
  });
});

describe("assembleRatesBundle", () => {
  it("is fully live when the key is present and every upstream responds", async () => {
    const bundle = await assembleRatesBundle({
      fredApiKey: "test-key",
      fetchImpl: routedFetch,
      now: NOW,
    });

    expect(bundle.source).toBe("live");
    expect(bundle.fetchedAt).toBe("2026-07-09T12:00:00.000Z");
    expect(bundle.policy.sofr).toEqual({ value: "3.58", asOf: "2026-07-08" });
    expect(bundle.auctions.find((a) => a.term === "13-week")?.investmentRate).toBe("3.823");
    expect(bundle.yieldCurve.asOf).toBe("2026-07-08");
    // History rides along with the headline fetch, ending on the same date.
    expect(bundle.history.sofr.at(-1)).toEqual(bundle.policy.sofr);
    expect(bundle.history.sofr.length).toBeGreaterThan(2);
  });

  it("falls back entirely to the snapshot when the key is absent and the network is down", async () => {
    vi.stubEnv("FRED_API_KEY", "");
    const bundle = await assembleRatesBundle({ fetchImpl: failingFetch, now: NOW });
    const snapshot = loadSnapshot();

    expect(bundle.source).toBe("snapshot");
    // A pure-snapshot bundle reports the capture time, not assembly time.
    expect(bundle.fetchedAt).toBe(snapshot.capturedAt);
    expect(bundle.policy).toEqual(snapshot.data.policy);
    expect(bundle.bills).toEqual(snapshot.data.bills);
    expect(bundle.mortgage30Year).toEqual(snapshot.data.mortgage30Year);
    expect(bundle.auctions).toEqual(snapshot.data.auctions);
    expect(bundle.yieldCurve).toEqual(snapshot.data.yieldCurve);
    expect(bundle.history).toEqual(snapshot.data.history);
  });

  it("is mixed when FRED has no key but Treasury responds — the no-key deploy", async () => {
    vi.stubEnv("FRED_API_KEY", "");
    const bundle = await assembleRatesBundle({ fetchImpl: routedFetch, now: NOW });
    const snapshot = loadSnapshot();

    expect(bundle.source).toBe("mixed");
    expect(bundle.fetchedAt).toBe("2026-07-09T12:00:00.000Z");
    // FRED numbers come from the snapshot…
    expect(bundle.policy).toEqual(snapshot.data.policy);
    // …while Treasury numbers are live, and every payload still carries asOf.
    expect(bundle.auctions.find((a) => a.term === "13-week")?.asOf).toBe("2026-07-06");
  });

  it("degrades a single failing upstream without touching the others", async () => {
    const fredDown: typeof fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.hostname === "api.stlouisfed.org") {
        return new Response("oops", { status: 500 });
      }
      return routedFetch(input);
    };

    const bundle = await assembleRatesBundle({
      fredApiKey: "test-key",
      fetchImpl: fredDown,
      now: NOW,
    });

    expect(bundle.source).toBe("mixed");
    expect(bundle.policy.sofr).toEqual(loadSnapshot().data.policy.sofr);
    // A degraded series falls back as a unit: headline and sparkline agree.
    expect(bundle.history.sofr).toEqual(loadSnapshot().data.history.sofr);
    expect(bundle.yieldCurve.asOf).toBe("2026-07-08");
  });
});

/**
 * The December 2026 incident: FiscalData answers 200 with October results.
 * Everything else is current, so `source` turns on the auctions alone.
 */
describe("auction sources", () => {
  const DEC_24 = () => new Date("2026-12-24T12:00:00.000Z");
  const DOWN = Symbol("down");

  const upstreams = (fiscal: unknown, direct: unknown): typeof fetch => async (input) => {
    const { hostname } = new URL(input instanceof Request ? input.url : String(input));
    const json = (body: unknown) =>
      body === DOWN
        ? new Response("down", { status: 503 })
        : new Response(JSON.stringify(body), { status: 200 });
    switch (hostname) {
      case "api.stlouisfed.org":
        return json({
          observations: [
            { date: "2026-12-22", value: "4.17" },
            { date: "2026-12-21", value: "4.16" },
          ],
        });
      case "home.treasury.gov":
        return new Response('Date,"3 Mo"\n12/23/2026,4.45', { status: 200 });
      case "api.fiscaldata.treasury.gov":
        return json(fiscal);
      case "www.treasurydirect.gov":
        return json(direct);
      default:
        throw new Error(`unexpected host ${hostname}`);
    }
  };
  const assemble = (fiscal: unknown, direct: unknown) =>
    assembleRatesBundle({ fredApiKey: "k", fetchImpl: upstreams(fiscal, direct), now: DEC_24 });
  const thirteenWeek = (bundle: Awaited<ReturnType<typeof assemble>>) =>
    bundle.auctions.find((a) => a.term === "13-week")!;

  const octoberDirect = treasuryDirectFixture.filter(
    (r) => r.competitiveAuctionCloseDate < "2026-10-16",
  );

  it("stale primary, fresh second source: live, on the newer results", async () => {
    const bundle = await assemble(staleFiscalFixture, treasuryDirectFixture);
    expect(bundle.source).toBe("live");
    expect(bundle.stale).toEqual([]);
    expect(thirteenWeek(bundle)).toMatchObject({ asOf: "2026-12-21", investmentRate: "4.454" });
    expect(bundle.auctions.map((a) => a.asOf)).toEqual([
      "2026-12-17",
      "2026-12-17",
      "2026-12-21",
      "2026-12-23",
      "2026-12-21",
      "2026-12-22",
    ]);
  });

  it("both stale: keeps the newest result but does not call it live", async () => {
    const bundle = await assemble(staleFiscalFixture, octoberDirect);
    expect(bundle.source).toBe("mixed");
    expect(bundle.stale).toEqual([...BILL_TERMS]);
    expect(bundle.fallbacks).toEqual([]);
    expect(thirteenWeek(bundle)).toMatchObject({ asOf: "2026-10-13", investmentRate: "4.185" });
  });

  it("primary down: the second source alone keeps the bundle live", async () => {
    const bundle = await assemble(DOWN, treasuryDirectFixture);
    expect(bundle.source).toBe("live");
    expect(thirteenWeek(bundle).asOf).toBe("2026-12-21");
  });

  it("second source down: the stale primary is labeled, not trusted", async () => {
    const bundle = await assemble(staleFiscalFixture, DOWN);
    expect(bundle.source).toBe("mixed");
    expect(bundle.stale).toContain("13-week");
    expect(thirteenWeek(bundle).asOf).toBe("2026-10-13");
  });

  it("both down: falls back to the snapshot for auctions only", async () => {
    const bundle = await assemble(DOWN, DOWN);
    expect(bundle.source).toBe("mixed");
    expect(bundle.fallbacks).toEqual([...BILL_TERMS]);
    expect(bundle.auctions).toEqual(loadSnapshot().data.auctions);
  });

  it("null rates in both feeds are skipped in favor of the last real result", async () => {
    const fiscal = {
      data: staleFiscalFixture.data.map((r) => ({
        ...r,
        ...(r.security_term === "13-Week" && { high_discnt_rate: "null", high_investment_rate: "null" }),
      })),
    };
    const direct = treasuryDirectFixture.map((r) => ({
      ...r,
      ...(r.cusip === "912797WL7" &&
        r.securityTerm === "13-Week" && { highRate: "", investmentRate: null }),
    }));
    const bundle = await assemble(fiscal, direct);
    expect(thirteenWeek(bundle)).toMatchObject({ asOf: "2026-12-14", highRate: "4.28" });
  });

  it("each term takes its newer source, and only the old term is flagged", async () => {
    const newer52 = {
      data: [
        {
          cusip: "TEST52WK0",
          security_type: "Bill",
          security_term: "52-Week",
          auction_date: "2026-12-23",
          issue_date: "2026-12-24",
          maturity_date: "2027-12-23",
          high_discnt_rate: "4.500000",
          high_investment_rate: "4.725000",
        },
        ...staleFiscalFixture.data,
      ],
    };
    const no26 = treasuryDirectFixture.filter((r) => r.securityTerm !== "26-Week");
    const bundle = await assemble(newer52, no26);
    const by = (term: string) => bundle.auctions.find((a) => a.term === term)!;
    expect(by("52-week").cusip).toBe("TEST52WK0"); // FiscalData
    expect(by("13-week").cusip).toBe("912797WL7"); // TreasuryDirect
    expect(by("26-week").asOf).toBe("2026-10-13"); // FiscalData, and old
    expect(bundle.stale).toEqual(["26-week"]);
    expect(bundle.source).toBe("mixed");
  });
});
