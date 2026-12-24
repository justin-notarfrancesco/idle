import type { Metadata } from "next";
import { Suspense } from "react";
import { TransfersView } from "@/components/transfers-view";

export const metadata: Metadata = { title: "Transfers · Idle" };

/**
 * Transfers route: the money-movement queue — approval workflow, cutoff
 * awareness, and settlement, all driven by the lib/ledger state machine.
 * The ledger is client state, seeded on first visit from the layout's rates.
 */
export default function TransfersPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="text-lg font-semibold tracking-tight">Transfers</h1>
      {/* useSearchParams (deep links open a transfer's detail) needs a
          Suspense boundary for prerendering. */}
      <Suspense fallback={null}>
        <TransfersView />
      </Suspense>
    </div>
  );
}
