import type { Metadata } from "next";
import { Suspense } from "react";
import { TransfersView } from "@/components/transfers-view";
import { getRatesBundle } from "@/lib/rates";

export const metadata: Metadata = { title: "Transfers · Idle" };

/**
 * Transfers route: the money-movement queue — approval workflow, cutoff
 * awareness, and settlement, all driven by the lib/ledger state machine.
 * The ledger is client state; the page passes only the rate inputs the
 * simulation needs to seed on first visit.
 */
export default async function TransfersPage() {
  const rates = await getRatesBundle();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="text-lg font-semibold tracking-tight">Transfers</h1>
      {/* useSearchParams (deep links open a transfer's detail) needs a
          Suspense boundary for prerendering. */}
      <Suspense fallback={null}>
        <TransfersView
          rates={{
            auctions: rates.auctions,
            moneyMarketRatePct: rates.policy.sofr.value,
          }}
        />
      </Suspense>
    </div>
  );
}
