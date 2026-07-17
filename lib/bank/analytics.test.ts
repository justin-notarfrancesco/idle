import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { BillAuction } from "@/lib/rates/types";
import {
  centsFromPlaidAmount,
  dailyIdleCashSeries,
  idleCashInsights,
  isIdleCashAccount,
  monthlyBankBurnCents,
  type AccountSnapshot,
  type BankTransaction,
  type ConnectedItemLike,
} from "./analytics";

// ---------------------------------------------------------------------------
// centsFromPlaidAmount

describe("centsFromPlaidAmount", () => {
  it("converts decimal dollars exactly", () => {
    expect(centsFromPlaidAmount(1203.42)).toBe(120_342n);
    expect(centsFromPlaidAmount(0)).toBe(0n);
    expect(centsFromPlaidAmount(0.01)).toBe(1n);
    expect(centsFromPlaidAmount(2_000_000)).toBe(200_000_000n);
  });

  it("keeps Plaid's sign convention (positive = outflow)", () => {
    expect(centsFromPlaidAmount(-110.5)).toBe(-11_050n);
    expect(centsFromPlaidAmount(-0.01)).toBe(-1n);
  });

  it("survives float representation noise on any 2-decimal amount", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }), (cents) => {
        expect(centsFromPlaidAmount(cents / 100)).toBe(BigInt(cents));
      }),
    );
  });

  it("rejects non-finite input", () => {
    expect(() => centsFromPlaidAmount(NaN)).toThrow(RangeError);
    expect(() => centsFromPlaidAmount(Infinity)).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// isIdleCashAccount

describe("isIdleCashAccount", () => {
  it("counts depository checking, savings, and cash management", () => {
    expect(isIdleCashAccount("depository", "checking")).toBe(true);
    expect(isIdleCashAccount("depository", "savings")).toBe(true);
    expect(isIdleCashAccount("depository", "cash management")).toBe(true);
    expect(isIdleCashAccount("depository", null)).toBe(true);
  });

  it("excludes cash that is already earning, and non-cash accounts", () => {
    expect(isIdleCashAccount("depository", "money market")).toBe(false);
    expect(isIdleCashAccount("depository", "cd")).toBe(false);
    expect(isIdleCashAccount("credit", "credit card")).toBe(false);
    expect(isIdleCashAccount("investment", "brokerage")).toBe(false);
    expect(isIdleCashAccount("loan", "mortgage")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// dailyIdleCashSeries

const CHECKING: AccountSnapshot = {
  accountId: "acc-1",
  currentCents: 100_000n, // $1,000 today
  asOfDate: "2026-07-17",
};

function txn(
  accountId: string,
  date: string,
  amountCents: bigint,
  pending = false,
): BankTransaction {
  return { accountId, date, amountCents, pending };
}

describe("dailyIdleCashSeries", () => {
  it("returns empty for no accounts, or when everything is in the future", () => {
    expect(dailyIdleCashSeries([], [], "2026-07-17")).toEqual([]);
    expect(
      dailyIdleCashSeries(
        [{ ...CHECKING, asOfDate: "2026-07-20" }],
        [],
        "2026-07-17",
      ),
    ).toEqual([]);
  });

  it("walks the balance backward through posted outflows and inflows", () => {
    // Today $1,000. Yesterday a $200 outflow posted; the day before, a $500
    // inflow. So closes: 7/15 → 1000 − (−500)?? — no: walking back from
    // 7/17: undo 7/17 (nothing) = 1000; undo 7/16's +$200 outflow → 7/15
    // close 1200; undo 7/15's −$500 inflow → 7/14 close 700.
    const series = dailyIdleCashSeries(
      [CHECKING],
      [txn("acc-1", "2026-07-16", 20_000n), txn("acc-1", "2026-07-15", -50_000n)],
      "2026-07-17",
    );
    expect(series).toEqual([
      { date: "2026-07-15", cents: 100_000n + 20_000n },
      { date: "2026-07-16", cents: 100_000n },
      { date: "2026-07-17", cents: 100_000n },
    ]);
  });

  it("ignores pending transactions — the bank's current balance already does", () => {
    const withPending = dailyIdleCashSeries(
      [CHECKING],
      [txn("acc-1", "2026-07-16", 999_999n, true)],
      "2026-07-17",
    );
    expect(withPending).toEqual([{ date: "2026-07-17", cents: 100_000n }]);
  });

  it("sums accounts and carries snapshots forward to `through`", () => {
    const savings: AccountSnapshot = {
      accountId: "acc-2",
      currentCents: 50_000n,
      asOfDate: "2026-07-16",
    };
    const series = dailyIdleCashSeries([CHECKING, savings], [], "2026-07-18");
    // 7/16: checking walks back to 100_000 (no txns), savings observed
    // 50_000; 7/17–18: both carried forward.
    expect(series).toEqual([
      { date: "2026-07-16", cents: 150_000n },
      { date: "2026-07-17", cents: 150_000n },
      { date: "2026-07-18", cents: 150_000n },
    ]);
  });

  it("clamps a reconstructed-negative day to zero idle cash", () => {
    // A $2,000 inflow posted 7/16 on a $1,000 balance → 7/15 closed at
    // −$1,000. Overdrawn cash forgoes no yield: clamp to 0. (The 7/15
    // zero-amount anchor extends the synced window back to that day.)
    const series = dailyIdleCashSeries(
      [CHECKING],
      [txn("acc-1", "2026-07-16", -200_000n), txn("acc-1", "2026-07-15", 0n)],
      "2026-07-17",
    );
    expect(series).toEqual([
      { date: "2026-07-15", cents: 0n },
      { date: "2026-07-16", cents: 100_000n },
      { date: "2026-07-17", cents: 100_000n },
    ]);
  });

  it("starts the series at the earliest posted transaction — never before", () => {
    // Only one txn, on 7/16: the day before it is outside the synced
    // window (assumption 3), so the series must not reach back to 7/15.
    const series = dailyIdleCashSeries(
      [CHECKING],
      [txn("acc-1", "2026-07-16", -200_000n)],
      "2026-07-17",
    );
    expect(series).toEqual([
      { date: "2026-07-16", cents: 100_000n },
      { date: "2026-07-17", cents: 100_000n },
    ]);
  });

  it("reconstruction + carry-forward: the last point equals the summed snapshots", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10_000_000_000n }),
        fc.array(
          fc.record({
            daysAgo: fc.integer({ min: 1, max: 30 }),
            amountCents: fc.bigInt({ min: -1_000_000n, max: 1_000_000n }),
          }),
          { maxLength: 20 },
        ),
        (currentCents, txns) => {
          const series = dailyIdleCashSeries(
            [{ accountId: "a", currentCents, asOfDate: "2026-07-17" }],
            txns.map((t) =>
              txn(
                "a",
                `2026-07-${String(17 - Math.min(t.daysAgo, 16)).padStart(2, "0")}`,
                t.amountCents,
              ),
            ),
            "2026-07-17",
          );
          expect(series.at(-1)).toEqual({ date: "2026-07-17", cents: currentCents });
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// monthlyBankBurnCents

describe("monthlyBankBurnCents", () => {
  it("averages gross posted outflows over the trailing 90 days", () => {
    const burn = monthlyBankBurnCents(
      [
        txn("a", "2026-07-01", 300_000n), // outflow, in window
        txn("a", "2026-06-01", 300_000n), // outflow, in window
        txn("a", "2026-07-02", -900_000n), // inflow — never counts
        txn("a", "2026-01-01", 900_000n), // outside the window
        txn("a", "2026-07-03", 300_000n, true), // pending — not posted
      ],
      "2026-07-17",
    );
    expect(burn).toBe(200_000n); // 600_000 / 3
  });

  it("is zero with no outflows", () => {
    expect(monthlyBankBurnCents([], "2026-07-17")).toBe(0n);
    expect(monthlyBankBurnCents([txn("a", "2026-07-01", -100n)], "2026-07-17")).toBe(0n);
  });
});

// ---------------------------------------------------------------------------
// idleCashInsights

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

/** Noon ET on 2026-07-17 (EDT, UTC−4). */
const NOW = new Date("2026-07-17T16:00:00Z");

function item(
  status: ConnectedItemLike["status"],
  accounts: ConnectedItemLike["accounts"],
): ConnectedItemLike {
  return { status, accounts };
}

const CHECKING_ACCOUNT = {
  id: "acc-1",
  type: "depository",
  subtype: "checking",
  currentCents: 200_000_000n, // $2M
  balanceAsOf: "2026-07-17T15:00:00Z",
};

describe("idleCashInsights", () => {
  it("returns zeros and no counter before any balance is observed", () => {
    const insights = idleCashInsights(
      [item("active", [{ ...CHECKING_ACCOUNT, currentCents: null, balanceAsOf: null }])],
      [],
      [AUCTION_13W],
      NOW,
    );
    expect(insights.idleCashCents).toBe(0n);
    expect(insights.lost).toBeNull();
    expect(insights.idleAccountIds).toEqual(["acc-1"]);
  });

  it("excludes revoked items and non-idle accounts from the cash figure", () => {
    const insights = idleCashInsights(
      [
        item("active", [
          CHECKING_ACCOUNT,
          {
            id: "acc-mm",
            type: "depository",
            subtype: "money market",
            currentCents: 999_999_999n,
            balanceAsOf: "2026-07-17T15:00:00Z",
          },
        ]),
        item("revoked", [
          {
            id: "acc-dead",
            type: "depository",
            subtype: "checking",
            currentCents: 999_999_999n,
            balanceAsOf: "2026-07-17T15:00:00Z",
          },
        ]),
      ],
      [],
      [AUCTION_13W],
      NOW,
    );
    expect(insights.idleAccountIds).toEqual(["acc-1"]);
    expect(insights.idleCashCents).toBe(200_000_000n);
  });

  it("produces live-counter inputs anchored to ET midnight today", () => {
    const insights = idleCashInsights(
      [item("active", [CHECKING_ACCOUNT])],
      [],
      [AUCTION_13W],
      NOW,
    );
    expect(insights.todayET).toBe("2026-07-17");
    const lost = insights.lost;
    expect(lost).not.toBeNull();
    if (lost === null) return;
    expect(lost.balanceCents).toBe(200_000_000n);
    expect(lost.rates.checkingYieldPct).toBe("0.01");
    expect(lost.bill.cusip).toBe(AUCTION_13W.cusip);
    // Midnight ET on 7/17 is 04:00 UTC (EDT).
    expect(lost.dayStartMs).toBe(Date.parse("2026-07-17T04:00:00Z"));
    // The snapshot is today's only observation, so no full day has passed —
    // both windowed bases fold zero days of history.
    expect(lost.mtdBaseCents).toBe(0n);
    expect(lost.trailingYearBaseCents).toBe(0n);
  });

  it("folds reconstructed history into the month-to-date base", () => {
    // A $1M outflow posted 7/16 means 7/01–7/15 closed at $3M, 7/16 at $2M.
    const insights = idleCashInsights(
      [item("active", [CHECKING_ACCOUNT])],
      [
        {
          accountId: "acc-1",
          date: "2026-07-16",
          amountCents: 100_000_000n,
          pending: false,
        },
        // Anchor the series' start before the month so MTD is fully covered.
        { accountId: "acc-1", date: "2026-06-20", amountCents: 0n, pending: false },
      ],
      [AUCTION_13W],
      NOW,
    );
    const lost = insights.lost;
    expect(lost).not.toBeNull();
    if (lost === null) return;
    expect(lost.mtdBaseCents).toBeGreaterThan(0n);
    // The trailing-year window also covers the June days the anchor opened
    // up, so it folds strictly more history than month-to-date.
    expect(lost.trailingYearBaseCents).toBeGreaterThan(lost.mtdBaseCents);
  });

  it("computes burn from the idle accounts' posted outflows only", () => {
    const insights = idleCashInsights(
      [
        item("active", [
          CHECKING_ACCOUNT,
          {
            id: "acc-mm",
            type: "depository",
            subtype: "money market",
            currentCents: 0n,
            balanceAsOf: "2026-07-17T15:00:00Z",
          },
        ]),
      ],
      [
        { accountId: "acc-1", date: "2026-07-10", amountCents: 300_000n, pending: false },
        // Outflow on the money-market account — not idle, not burn.
        { accountId: "acc-mm", date: "2026-07-10", amountCents: 900_000n, pending: false },
      ],
      [AUCTION_13W],
      NOW,
    );
    expect(insights.burnCents).toBe(100_000n);
  });
});
