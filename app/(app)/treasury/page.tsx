import type { Metadata } from "next";
import { TBillLadder } from "@/components/tbill-ladder";
import { TreasuryRates } from "@/components/treasury-rates";

export const metadata: Metadata = { title: "Treasury · Idle" };

/**
 * Treasury route. The top section is the current rate environment; below it,
 * the ladder builder prices rungs from those same auctions. Both read the
 * demo layout's rates bundle; the ledger side is client state.
 */
export default function TreasuryPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="text-lg font-semibold tracking-tight">Treasury</h1>

      <TreasuryRates />

      {/* The tour's "build a ladder" stop; scroll-mt clears the sticky bar. */}
      <div id="ladder" className="scroll-mt-16">
        <TBillLadder />
      </div>
    </div>
  );
}
