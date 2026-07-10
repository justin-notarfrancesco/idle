import { Suspense } from "react";
import { connection } from "next/server";
import { getRatesBundle } from "@/lib/rates";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 font-sans">
      <h1 className="text-4xl font-semibold tracking-tight">
        Idle — coming soon
      </h1>
      <ThirteenWeekBill />
      <Suspense fallback={null}>
        <ServerTime />
      </Suspense>
    </main>
  );
}

/**
 * Live 13-week T-bill rate — first real data through the rates pipeline.
 * `getRatesBundle()` is cached, so this renders into the static shell and
 * revalidates with the bundle.
 */
async function ThirteenWeekBill() {
  const rates = await getRatesBundle();
  const bill = rates.auctions.find((auction) => auction.term === "13-week");

  if (bill === undefined) {
    return null;
  }
  return (
    <p className="text-lg" data-testid="bill-13-week">
      13-week T-bill: <span className="font-medium">{bill.investmentRate}%</span>{" "}
      <span className="text-muted-foreground">(as of {bill.asOf})</span>
    </p>
  );
}

// Server time must be computed per-request, never at build time — hence
// connection() inside a Suspense boundary.
async function ServerTime() {
  await connection();
  return (
    <p className="text-muted-foreground" data-testid="server-time">
      Server time: {new Date().toISOString()}
    </p>
  );
}
