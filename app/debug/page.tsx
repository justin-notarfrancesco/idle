import { LedgerDebug } from "@/components/ledger-debug";
import { getRatesBundle } from "@/lib/rates";

/**
 * Bare debug page for the ledger simulation. This is the seam where live
 * data meets the simulation: the cached rates bundle is fetched server-side
 * (ARCHITECTURE.md §2) and handed to the client store, which prices seeded
 * T-bill purchases and money-market dividends from it.
 */
export default async function DebugPage() {
  const rates = await getRatesBundle();
  return (
    <LedgerDebug
      rates={{
        auctions: rates.auctions,
        moneyMarketRatePct: rates.policy.sofr.value,
      }}
    />
  );
}
