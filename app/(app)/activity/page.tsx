import type { Metadata } from "next";
import { ActivityView } from "@/components/activity-view";
import { getRatesBundle } from "@/lib/rates";

export const metadata: Metadata = { title: "Activity · Idle" };

/** Rates ride along so a first visit that lands here can still seed the demo. */
export default async function ActivityPage() {
  const rates = await getRatesBundle();
  return (
    <ActivityView
      rates={{
        auctions: rates.auctions,
        moneyMarketRatePct: rates.policy.sofr.value,
      }}
    />
  );
}
