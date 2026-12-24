import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { CHECKING_APY_PCT, annualizedYieldLost, thirteenWeekBillYield } from "@/lib/analysis";
import { formatMoney, money, moneyFromString } from "@/lib/money";
import { getCurrentRatesBundle } from "@/lib/rates";

/**
 * Open Graph image for shared yield-lost figures: /api/og?balance=2500000.00
 * renders "what that balance forgoes in a year" at the latest cached rates.
 *
 * The balance is parsed by the same Money constructor as everything else;
 * anything unparseable (or non-positive) falls back to the $2,000,000
 * example rather than erroring — a broken share link should still unfurl
 * into something sensible.
 */

const DEFAULT_BALANCE_CENTS = 200_000_000n; // $2,000,000

function balanceFromQuery(raw: string | null): bigint {
  if (raw === null) return DEFAULT_BALANCE_CENTS;
  try {
    const cents = moneyFromString(raw).cents;
    return cents > 0n ? cents : DEFAULT_BALANCE_CENTS;
  } catch {
    return DEFAULT_BALANCE_CENTS;
  }
}

/** "$76,260.00" → "$76,260" — whole dollars read better at poster size. */
function wholeDollars(cents: bigint): string {
  return formatMoney(money(cents)).replace(/\.\d+$/, "");
}

export async function GET(request: NextRequest): Promise<Response> {
  const balanceCents = balanceFromQuery(request.nextUrl.searchParams.get("balance"));
  const rates = await getCurrentRatesBundle();
  const bill = thirteenWeekBillYield(rates.auctions);
  const lostCents = annualizedYieldLost(balanceCents, {
    billYieldPct: bill.beyPct,
    checkingYieldPct: CHECKING_APY_PCT,
  });

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: "#09090b",
          color: "#fafafa",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {/* Brand mark: the two staggered bars from the app icon, rebuilt with
              divs since satori can't render the LogoMark SVG component. */}
          <div style={{ display: "flex", alignItems: "flex-start", gap: 4, height: 34 }}>
            <div style={{ width: 8, height: 25, borderRadius: 9999, backgroundColor: "#fafafa", marginTop: 9 }} />
            <div style={{ width: 8, height: 25, borderRadius: 9999, backgroundColor: "#fafafa" }} />
          </div>
          <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: -0.5 }}>idle</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 36, color: "#a1a1aa" }}>
            {`${wholeDollars(balanceCents)} sitting in checking forgoes`}
          </div>
          <div style={{ fontSize: 132, fontWeight: 700, letterSpacing: -4 }}>
            {wholeDollars(lostCents)}
          </div>
          <div style={{ fontSize: 36, color: "#a1a1aa" }}>
            a year vs 13-week Treasury bills
          </div>
        </div>

        <div style={{ display: "flex", fontSize: 24, color: "#71717a" }}>
          {`${bill.beyPct}% bond-equivalent yield, ${bill.asOf} auction${rates.stale.includes("13-week") ? " (out of date)" : ""} · vs ${CHECKING_APY_PCT}% checking · demo by a fictional company`}
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
