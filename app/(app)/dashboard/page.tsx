import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard";
import { getRatesBundle } from "@/lib/rates";

export const metadata: Metadata = { title: "Dashboard · Idle" };

/**
 * Dashboard route. `getRatesBundle()` is cached ("use cache", 6h SWR), so
 * this renders into the static shell and arrives instantly with the last
 * known rates — the client then revalidates the freshness stamp quietly.
 * The ledger itself is client state; the page passes only the rate inputs
 * the simulation needs.
 */
export default async function DashboardPage() {
  const rates = await getRatesBundle();
  return (
    <Dashboard
      rates={{
        auctions: rates.auctions,
        moneyMarketRatePct: rates.policy.sofr.value,
      }}
      freshness={{ fetchedAt: rates.fetchedAt, source: rates.source }}
    />
  );
}
