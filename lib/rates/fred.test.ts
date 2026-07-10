import { describe, expect, it } from "vitest";
import {
  FRED_MISSING_VALUE,
  FredError,
  fetchFredRateHistory,
  fetchLatestFredRate,
  fredObservationHistory,
  latestFredObservation,
} from "./fred";
import { fredObservationsResponseSchema } from "./schemas";
import sofrFixture from "./__fixtures__/fred-sofr-observations.json";
import mortgageFixture from "./__fixtures__/fred-mortgage30us-observations.json";

// Fixtures are real SOFR / MORTGAGE30US data captured 2026-07-09; the SOFR
// series includes the genuine July 3rd holiday gap FRED reports as ".".

describe("fredObservationsResponseSchema", () => {
  it("accepts the recorded SOFR response", () => {
    const parsed = fredObservationsResponseSchema.parse(sofrFixture);
    expect(parsed.observations.length).toBeGreaterThan(10);
    expect(parsed.observations[0]).toEqual({ date: "2026-07-08", value: "3.58" });
  });

  it("accepts the recorded weekly MORTGAGE30US response", () => {
    const parsed = fredObservationsResponseSchema.parse(mortgageFixture);
    expect(parsed.observations[0]).toEqual({ date: "2026-07-09", value: "6.49" });
  });

  it("rejects observations with malformed dates", () => {
    expect(() =>
      fredObservationsResponseSchema.parse({
        observations: [{ date: "07/08/2026", value: "3.58" }],
      }),
    ).toThrow();
  });

  it("rejects a response without observations", () => {
    expect(() =>
      fredObservationsResponseSchema.parse({ error_code: 400, error_message: "Bad Request" }),
    ).toThrow();
  });
});

describe("latestFredObservation", () => {
  const parsed = fredObservationsResponseSchema.parse(sofrFixture);

  it("returns the newest observation with its own date as asOf", () => {
    expect(latestFredObservation(parsed.observations, "SOFR")).toEqual({
      value: "3.58",
      asOf: "2026-07-08",
    });
  });

  it('skips "." missing values and keeps the matching date', () => {
    // Start the window at the real July 3rd holiday "." so it is the newest row.
    const fromHoliday = parsed.observations.filter((o) => o.date <= "2026-07-03");
    expect(fromHoliday[0]).toEqual({ date: "2026-07-03", value: FRED_MISSING_VALUE });
    expect(latestFredObservation(fromHoliday, "SOFR")).toEqual({
      value: "3.64",
      asOf: "2026-07-02",
    });
  });

  it('throws when every observation is "."', () => {
    const allMissing = [
      { date: "2026-07-03", value: "." },
      { date: "2026-07-04", value: "." },
    ];
    expect(() => latestFredObservation(allMissing, "SOFR")).toThrow(FredError);
  });

  it("normalizes rate strings (trailing zeros trimmed)", () => {
    expect(latestFredObservation([{ date: "2026-07-08", value: "3.5800" }], "SOFR")).toEqual({
      value: "3.58",
      asOf: "2026-07-08",
    });
  });
});

describe("fredObservationHistory", () => {
  const parsed = fredObservationsResponseSchema.parse(sofrFixture);

  it("returns ascending history ending at the latest observation", () => {
    const { latest, history } = fredObservationHistory(parsed.observations, "SOFR");
    expect(latest).toEqual({ value: "3.58", asOf: "2026-07-08" });
    expect(history.at(-1)).toEqual(latest);
    expect(history[0]).toEqual({ value: "3.61", asOf: "2026-06-22" });
    const dates = history.map((o) => o.asOf);
    expect(dates).toEqual([...dates].sort());
  });

  it('drops "." holiday rows from the history', () => {
    const { history } = fredObservationHistory(parsed.observations, "SOFR");
    expect(history.some((o) => o.asOf === "2026-07-03")).toBe(false);
    expect(history).toHaveLength(12); // 13 fixture rows, one of them "."
  });

  it("anchors the window to the latest observation's date, not the clock", () => {
    const { history } = fredObservationHistory(parsed.observations, "SOFR", 3);
    expect(history.map((o) => o.asOf)).toEqual(["2026-07-06", "2026-07-07", "2026-07-08"]);
  });

  it("normalizes values in the history", () => {
    const { history } = fredObservationHistory(
      [
        { date: "2026-07-08", value: "3.5800" },
        { date: "2026-07-07", value: "3.60" },
      ],
      "SOFR",
    );
    expect(history.map((o) => o.value)).toEqual(["3.6", "3.58"]);
  });

  it("throws when every observation is missing", () => {
    expect(() => fredObservationHistory([{ date: "2026-07-03", value: "." }], "SOFR")).toThrow(
      FredError,
    );
  });
});

describe("fetchFredRateHistory", () => {
  it("makes one request and returns latest + history together", async () => {
    const requests: URL[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      requests.push(new URL(input instanceof Request ? input.url : String(input)));
      return new Response(JSON.stringify(sofrFixture), { status: 200 });
    };

    const series = await fetchFredRateHistory("SOFR", { apiKey: "test-key", fetchImpl });

    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.get("limit")).toBe("45");
    expect(series.latest).toEqual({ value: "3.58", asOf: "2026-07-08" });
    expect(series.history.length).toBeGreaterThan(2);
  });

  it("throws a FredError on HTTP errors", async () => {
    const fetchImpl: typeof fetch = async () => new Response("nope", { status: 500 });
    await expect(fetchFredRateHistory("SOFR", { apiKey: "k", fetchImpl })).rejects.toThrow(
      FredError,
    );
  });
});

describe("fetchLatestFredRate", () => {
  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  it("requests the series with the key and parses the latest value", async () => {
    const requests: URL[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      requests.push(new URL(input instanceof Request ? input.url : String(input)));
      return jsonResponse(sofrFixture);
    };

    const rate = await fetchLatestFredRate("SOFR", { apiKey: "test-key", fetchImpl });

    expect(rate).toEqual({ value: "3.58", asOf: "2026-07-08" });
    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.get("series_id")).toBe("SOFR");
    expect(requests[0].searchParams.get("api_key")).toBe("test-key");
    expect(requests[0].searchParams.get("file_type")).toBe("json");
    expect(requests[0].searchParams.get("sort_order")).toBe("desc");
  });

  it("throws a FredError on HTTP errors without leaking the URL (it carries the key)", async () => {
    const fetchImpl: typeof fetch = async () => new Response("nope", { status: 400 });

    const attempt = fetchLatestFredRate("SOFR", { apiKey: "secret-key", fetchImpl });
    await expect(attempt).rejects.toThrow(FredError);
    await expect(attempt).rejects.not.toThrow(/secret-key/);
  });

  it("rejects a response that fails schema validation", async () => {
    const fetchImpl: typeof fetch = async () => jsonResponse({ observations: "not-an-array" });
    await expect(fetchLatestFredRate("SOFR", { apiKey: "k", fetchImpl })).rejects.toThrow();
  });
});
