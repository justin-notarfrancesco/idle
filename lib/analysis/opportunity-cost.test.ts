import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { BillAuction } from "@/lib/rates/types";
import {
  CHECKING_APY_PCT,
  accrualOverMs,
  annualizedYieldLost,
  monthToDateWindow,
  thirteenWeekBillYield,
  trailingYearWindow,
  yieldLost,
  type DailyBalance,
  type OpportunityRates,
} from "./opportunity-cost";

/** The real 13-week auction from the checked-in snapshot (2026-07-06). */
const AUCTION_13W: BillAuction = {
  term: "13-week",
  cusip: "912797UJ4",
  asOf: "2026-07-06",
  issueDate: "2026-07-09",
  maturityDate: "2026-10-08",
  highRate: "3.735",
  investmentRate: "3.823",
};

const RATES: OpportunityRates = { billYieldPct: "4.000", checkingYieldPct: CHECKING_APY_PCT };

function constantBalances(cents: bigint, from: string, days: number): DailyBalance[] {
  const series: DailyBalance[] = [];
  let d = from;
  for (let i = 0; i < days; i++) {
    series.push({ date: d, cents });
    const next = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000);
    d = next.toISOString().slice(0, 10);
  }
  return series;
}

describe("thirteenWeekBillYield", () => {
  it("reproduces Treasury's published investment rate from the discount rate", () => {
    // 91 actual days (2026-07-09 → 2026-10-08), no Feb 29 in the year after
    // issue, so y = 365 and BEY = 365·d / (360 − d·t) with d = 0.03735:
    //   365 × 0.03735 = 13.63275
    //   360 − 0.03735 × 91 = 356.60115
    //   13.63275 / 356.60115 = 0.0382295… → "3.823"
    const bill = thirteenWeekBillYield([AUCTION_13W]);
    expect(bill.beyPct).toBe("3.823");
    expect(bill.beyPct).toBe(AUCTION_13W.investmentRate);
    expect(bill.discountRatePct).toBe("3.735");
    expect(bill.asOf).toBe("2026-07-06");
    expect(bill.cusip).toBe("912797UJ4");
  });

  it("uses a 366-day year when the year after issue contains February 29", () => {
    // Issue 2027-12-02: the following year runs through 2028-12-01 and
    // contains 2028-02-29, so Treasury's rule annualizes over 366 days.
    // BEY = 366 × 0.04 / (360 − 0.04 × 91) = 14.64 / 356.36 = 0.0410809… → "4.108"
    // (a 365-day year would give 14.60 / 356.36 = "4.097").
    const leapAuction: BillAuction = {
      ...AUCTION_13W,
      asOf: "2027-11-29",
      issueDate: "2027-12-02",
      maturityDate: "2028-03-02",
      highRate: "4",
      investmentRate: "4.108",
    };
    expect(thirteenWeekBillYield([leapAuction]).beyPct).toBe("4.108");
  });

  it("stays on a 365-day year when Feb 29 falls just outside the coupon year", () => {
    // Issue 2028-03-02: 2028 is a leap year but its Feb 29 precedes issue,
    // and the coupon year ends 2029-03-02 before any other leap day — so
    // y = 365 and BEY = 365 × 0.04 / (360 − 0.04 × 91) = 14.6 / 356.36 → "4.097".
    const justAfterLeapDay: BillAuction = {
      ...AUCTION_13W,
      issueDate: "2028-03-02",
      maturityDate: "2028-06-01",
      highRate: "4",
      investmentRate: "4.097",
    };
    expect(thirteenWeekBillYield([justAfterLeapDay]).beyPct).toBe("4.097");

    // Issue 2027-02-20: the coupon year ends 2028-02-20, nine days before
    // 2028-02-29 — still a 365-day year.
    const justBeforeLeapDay: BillAuction = {
      ...AUCTION_13W,
      issueDate: "2027-02-20",
      maturityDate: "2027-05-21",
      highRate: "4",
      investmentRate: "4.097",
    };
    expect(thirteenWeekBillYield([justBeforeLeapDay]).beyPct).toBe("4.097");
  });

  it("throws when the bundle has no 13-week auction", () => {
    expect(() => thirteenWeekBillYield([{ ...AUCTION_13W, term: "26-week" }])).toThrow(RangeError);
  });
});

describe("yieldLost", () => {
  it("golden value: constant $2,000,000 for all 30 days of June at 4% vs 0.01%", () => {
    // cent-days = 200,000,000¢ × 30 = 6,000,000,000
    // bill leg:     6e9 × 0.04    / 365 = 240,000,000 / 365 = 657,534.24… → 657,534¢
    // checking leg: 6e9 × 0.0001 / 365 =     600,000 / 365 =   1,643.83… →   1,644¢
    // lost = 657,534 − 1,644 = 655,890¢ = $6,558.90
    const balances = constantBalances(200_000_000n, "2026-06-01", 30);
    const result = yieldLost(balances, RATES, { from: "2026-06-01", to: "2026-06-30" });
    expect(result.balanceCentDays).toBe(6_000_000_000n);
    expect(result.billInterestCents).toBe(657_534n);
    expect(result.checkingInterestCents).toBe(1_644n);
    expect(result.lostCents).toBe(655_890n);
    expect(result.daysWithBalance).toBe(30);
  });

  it("golden value: varying balances, hand-summed", () => {
    // $1,000 + $2,000 + $0 over three days at 5% vs 0%:
    // cent-days = 100,000 + 200,000 = 300,000
    // bill leg: 300,000 × 0.05 / 365 = 15,000 / 365 = 41.09… → 41¢; checking 0¢.
    const balances: DailyBalance[] = [
      { date: "2026-07-01", cents: 100_000n },
      { date: "2026-07-02", cents: 200_000n },
      { date: "2026-07-03", cents: 0n },
    ];
    const result = yieldLost(
      balances,
      { billYieldPct: "5", checkingYieldPct: "0" },
      { from: "2026-07-01", to: "2026-07-03" },
    );
    expect(result.balanceCentDays).toBe(300_000n);
    expect(result.lostCents).toBe(41n);
    expect(result.daysWithBalance).toBe(2);
  });

  it("counts window days missing from the series as zero balance", () => {
    // Series covers only July 3–4; the July 1–4 window adds two zero days.
    const balances = constantBalances(100_000_000n, "2026-07-03", 2);
    const result = yieldLost(balances, RATES, { from: "2026-07-01", to: "2026-07-04" });
    expect(result.balanceCentDays).toBe(200_000_000n);
    expect(result.daysWithBalance).toBe(2);
  });

  it("returns zeros for an empty window (from > to)", () => {
    const result = yieldLost(
      constantBalances(100_000_000n, "2026-07-01", 5),
      RATES,
      { from: "2026-07-02", to: "2026-07-01" },
    );
    expect(result.lostCents).toBe(0n);
    expect(result.balanceCentDays).toBe(0n);
    expect(result.daysWithBalance).toBe(0);
  });

  it("rejects negative balances — the ledger cannot overdraw", () => {
    expect(() =>
      yieldLost(
        [{ date: "2026-07-01", cents: -1n }],
        RATES,
        { from: "2026-07-01", to: "2026-07-01" },
      ),
    ).toThrow(RangeError);
  });
});

describe("annualizedYieldLost", () => {
  it("golden value: $2,000,000 at the snapshot's 3.823% BEY vs 0.01%", () => {
    // bill leg:     200,000,000¢ × 0.03823 = 7,646,000¢ exactly ($76,460)
    // checking leg: 200,000,000¢ × 0.0001  =    20,000¢ exactly ($200)
    // lost = 7,626,000¢ = $76,260 a year
    const lost = annualizedYieldLost(200_000_000n, {
      billYieldPct: "3.823",
      checkingYieldPct: CHECKING_APY_PCT,
    });
    expect(lost).toBe(7_626_000n);
  });

  it("rejects a negative balance", () => {
    expect(() => annualizedYieldLost(-1n, RATES)).toThrow(RangeError);
  });
});

describe("accrualOverMs", () => {
  const TICKER_RATES: OpportunityRates = { billYieldPct: "5.00", checkingYieldPct: "0.01" };

  it("golden value: $2.1M for 60 seconds at 5% vs 0.01%", () => {
    // bill leg: 210,000,000 × 500 × 60,000 / (10² × 100 × 365 × 86,400,000)
    //         = 6.3e15 / 3.1536e14 = 19.977… → 20¢
    // checking leg: 210,000,000 × 1 × 60,000 / same = 0.039… → 0¢
    expect(accrualOverMs(210_000_000n, TICKER_RATES, 60_000)).toBe(20n);
  });

  it("is zero at zero elapsed time", () => {
    expect(accrualOverMs(210_000_000n, TICKER_RATES, 0)).toBe(0n);
  });

  it("never drifts from the true accrual over a 60-second window", () => {
    // Simulate the dashboard ticker: one recomputation every 250ms for 60s.
    // At every tick the displayed value must equal the half-even rounding of
    // the exact real-valued accrual (checked against an independent
    // decimal.js computation), i.e. within half a cent of truth — and it
    // must never decrease. Because the value is a pure function of elapsed
    // time there is no per-tick error to accumulate.
    const Dec = Decimal.clone({ precision: 50, rounding: Decimal.ROUND_HALF_EVEN });
    const balance = 210_000_000n;
    const msPerYear = new Dec(365).mul(86_400_000);
    const exactLeg = (ratePct: string, ms: number) =>
      new Dec(balance.toString()).mul(new Dec(ratePct).div(100)).mul(ms).div(msPerYear);

    let previous = -1n;
    for (let tick = 1; tick <= 240; tick++) {
      const elapsedMs = tick * 250;
      const displayed = accrualOverMs(balance, TICKER_RATES, elapsedMs);

      const expected =
        BigInt(exactLeg("5.00", elapsedMs).toFixed(0)) -
        BigInt(exactLeg("0.01", elapsedMs).toFixed(0));
      expect(displayed).toBe(expected);
      expect(displayed >= previous).toBe(true);
      previous = displayed;
    }
    // And the endpoint matches the hand-computed golden value above.
    expect(previous).toBe(20n);
  });

  it("rejects malformed rates, negative balances, and fractional time", () => {
    expect(() => accrualOverMs(1n, { billYieldPct: "5%", checkingYieldPct: "0" }, 1)).toThrow(
      SyntaxError,
    );
    expect(() => accrualOverMs(-1n, TICKER_RATES, 1)).toThrow(RangeError);
    expect(() => accrualOverMs(1n, TICKER_RATES, 1.5)).toThrow(RangeError);
    expect(() => accrualOverMs(1n, TICKER_RATES, -1)).toThrow(RangeError);
  });
});

describe("windows", () => {
  it("monthToDateWindow spans the 1st through today", () => {
    expect(monthToDateWindow("2026-07-10")).toEqual({ from: "2026-07-01", to: "2026-07-10" });
    expect(monthToDateWindow("2026-07-01")).toEqual({ from: "2026-07-01", to: "2026-07-01" });
  });

  it("trailingYearWindow spans 365 days inclusive", () => {
    const window = trailingYearWindow("2026-07-10");
    expect(window).toEqual({ from: "2025-07-11", to: "2026-07-10" });
  });
});
