"use client";

/**
 * The Treasury page's rate environment: the bill curve the ladder buys from,
 * plus the policy rates that anchor it, read from the shared rates bundle.
 */

import { AsOf, formatAsOf } from "@/components/as-of";
import { RateStat } from "@/components/rate-stat";
import { useRates } from "@/components/rates-provider";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { YieldCurveMini } from "@/components/yield-curve-mini";
import type { RateKey } from "@/lib/rates/types";

export function TreasuryRates() {
  const { bundle: rates } = useRates();
  // The curve's freshness is its youngest auction result.
  const latestAuction = rates.auctions.reduce((a, b) => (a.asOf >= b.asOf ? a : b));
  const staleAuctions = rates.auctions.filter((a) => rates.stale.includes(a.term));

  const fredNote = (seriesName: string, key: RateKey) => (
    <p>
      {seriesName}, published by FRED (Federal Reserve Bank of St.&nbsp;Louis),
      fetched server-side and cached for up to 6 hours.
      {rates.fallbacks.includes(key) && " Currently served from a bundled snapshot."}
      {rates.stale.includes(key) && " Out of date: a newer value should have been published."}
    </p>
  );

  return (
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
                  Auction results from U.S. Treasury FiscalData and
                  TreasuryDirect, whichever is newer for each term, fetched
                  server-side and cached for up to 6 hours. Each maturity
                  shows its own most recent auction.
                </p>
              }
            />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <YieldCurveMini auctions={rates.auctions} />
          {staleAuctions.length > 0 && (
            <p data-testid="stale-auctions" className="mt-2 text-xs text-muted-foreground">
              Out of date:{" "}
              {staleAuctions.map((a) => `${a.term} (${formatAsOf(a.asOf)} auction)`).join(", ")}.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <RateStat
          label="SOFR"
          observation={rates.policy.sofr}
          stale={rates.stale.includes("sofr")}
          history={rates.history.sofr}
          source={fredNote("Secured Overnight Financing Rate", "sofr")}
        />
        <RateStat
          label="Effective fed funds"
          observation={rates.policy.effectiveFedFunds}
          stale={rates.stale.includes("effectiveFedFunds")}
          history={rates.history.effectiveFedFunds}
          source={fredNote("Effective Federal Funds Rate", "effectiveFedFunds")}
        />
        <RateStat
          label="13-week bill (secondary)"
          observation={rates.bills.threeMonth}
          stale={rates.stale.includes("threeMonth")}
          history={rates.history.threeMonth}
          source={fredNote("3-Month Treasury Bill Secondary Market Rate", "threeMonth")}
        />
        <RateStat
          label="26-week bill (secondary)"
          observation={rates.bills.sixMonth}
          stale={rates.stale.includes("sixMonth")}
          history={rates.history.sixMonth}
          source={fredNote("6-Month Treasury Bill Secondary Market Rate", "sixMonth")}
        />
      </div>
    </section>
  );
}
