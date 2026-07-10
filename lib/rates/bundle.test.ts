import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assembleRatesBundle } from "./bundle";
import { normalizeRate, snapshotSchema } from "./schemas";
import { loadSnapshot } from "./snapshot";
import { BILL_TERMS } from "./types";
import snapshotJson from "./snapshot.json";
import sofrFixture from "./__fixtures__/fred-sofr-observations.json";
import auctionsFixture from "./__fixtures__/treasury-bill-auctions.json";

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
