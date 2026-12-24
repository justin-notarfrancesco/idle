"use client";

/** The landing page's rate consumers, bound to the shared rates bundle. */

import { LiveForgoneCounter } from "@/components/landing/live-forgone-counter";
import { RatesTicker, type RateTick } from "@/components/landing/rates-ticker";
import { useRates } from "@/components/rates-provider";
import { YourNumber } from "@/components/your-number";
import { thirteenWeekBillYield } from "@/lib/analysis";

export function LandingCounter() {
  const { bundle } = useRates();
  return (
    <LiveForgoneCounter
      bill={thirteenWeekBillYield(bundle.auctions)}
      stale={bundle.stale.includes("13-week")}
    />
  );
}

export function LandingYourNumber() {
  const { bundle } = useRates();
  return (
    <YourNumber
      bill={thirteenWeekBillYield(bundle.auctions)}
      stale={bundle.stale.includes("13-week")}
    />
  );
}

export function LandingTicker() {
  const { bundle, checked } = useRates();
  const bill = thirteenWeekBillYield(bundle.auctions);
  const ticks: RateTick[] = [
    { key: "sofr", label: "SOFR", ...bundle.policy.sofr },
    { key: "effectiveFedFunds", label: "Fed funds (effective)", ...bundle.policy.effectiveFedFunds },
    { key: "13-week", label: "13-week bill (BEY)", value: bill.beyPct, asOf: bill.asOf },
    { key: "threeMonth", label: "3-month bill", ...bundle.bills.threeMonth },
    { key: "sixMonth", label: "6-month bill", ...bundle.bills.sixMonth },
    { key: "mortgage30Year", label: "30-year mortgage", ...bundle.mortgage30Year },
  ];
  return (
    <RatesTicker ticks={ticks} source={checked ? bundle.source : null} stale={bundle.stale} />
  );
}
