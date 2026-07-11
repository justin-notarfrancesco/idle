import type { Metadata } from "next";
import { AsOf } from "@/components/as-of";
import { RateStat } from "@/components/rate-stat";
import { TBillLadder } from "@/components/tbill-ladder";
import { YieldCurveMini } from "@/components/yield-curve-mini";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getRatesBundle } from "@/lib/rates";

export const metadata: Metadata = { title: "Treasury · Idle" };

/**
 * Treasury route. The top section is the current rate environment straight
 * from the cached bundle — the bill curve the ladder buys from, plus the
 * policy rates that anchor it. Below it, the ladder builder prices rungs
 * from those same auctions; the ledger side of it is client state, so the
 * page passes only the rate inputs the simulation needs.
 */
export default async function TreasuryPage() {
  const rates = await getRatesBundle();
  // The curve's freshness is its youngest auction result.
  const latestAuction = rates.auctions.reduce((a, b) => (a.asOf >= b.asOf ? a : b));

  const fredNote = (seriesName: string) => (
    <p>
      {seriesName}, published by FRED (Federal Reserve Bank of St.&nbsp;Louis),
      fetched server-side and cached for up to 6 hours.
      {rates.source !== "live" && " Currently served from a bundled snapshot."}
    </p>
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="text-lg font-semibold tracking-tight">Treasury</h1>

      <section aria-label="Rate environment" className="flex flex-col gap-3">
        <Card>
          <CardHeader>
            <CardTitle>Rate environment</CardTitle>
            <CardDescription className="flex flex-wrap items-baseline justify-between gap-2">
              <span>
                Bill yields by maturity — investment rate at the most recent
                auction of each term
              </span>
              <AsOf
                value={latestAuction.asOf}
                prefix="latest auction"
                source={
                  <p>
                    Auction results from U.S. Treasury FiscalData, fetched
                    server-side and cached for up to 6 hours. Each maturity
                    shows its own most recent auction.
                    {rates.source !== "live" &&
                      " Currently served from a bundled snapshot."}
                  </p>
                }
              />
            </CardDescription>
          </CardHeader>
          <CardContent>
            <YieldCurveMini auctions={rates.auctions} />
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <RateStat
            label="SOFR"
            observation={rates.policy.sofr}
            history={rates.history.sofr}
            source={fredNote("Secured Overnight Financing Rate")}
          />
          <RateStat
            label="Effective fed funds"
            observation={rates.policy.effectiveFedFunds}
            history={rates.history.effectiveFedFunds}
            source={fredNote("Effective Federal Funds Rate")}
          />
          <RateStat
            label="13-week bill (secondary)"
            observation={rates.bills.threeMonth}
            history={rates.history.threeMonth}
            source={fredNote("3-Month Treasury Bill Secondary Market Rate")}
          />
          <RateStat
            label="26-week bill (secondary)"
            observation={rates.bills.sixMonth}
            history={rates.history.sixMonth}
            source={fredNote("6-Month Treasury Bill Secondary Market Rate")}
          />
        </div>
      </section>

      {/* The tour's "build a ladder" stop; scroll-mt clears the sticky bar. */}
      <div id="ladder" className="scroll-mt-16">
        <TBillLadder
          rates={{
            auctions: rates.auctions,
            moneyMarketRatePct: rates.policy.sofr.value,
          }}
        />
      </div>
    </div>
  );
}
