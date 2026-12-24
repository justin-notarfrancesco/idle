import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LogoMark } from "@/components/logo";
import { MoneyText } from "@/components/money-text";
import { SiteFooter } from "@/components/site-footer";
import { YourNumber } from "@/components/your-number";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CHECKING_APY_PCT,
  annualizedYieldLost,
  thirteenWeekBillYield,
} from "@/lib/analysis";
import { moneyFromString, toDecimalString, type Money } from "@/lib/money";
import { getCurrentRatesBundle } from "@/lib/rates";

/**
 * The public landing for shared yield-lost figures — no app shell, one
 * number. `?balance=2500000.00` is parsed by the Money constructor (garbage
 * degrades to the interactive widget with nothing prefilled) and the figure
 * is re-derived from the cached rates, so an old link always shows
 * today's cost, not a stale screenshot. The OG image for the unfurl comes
 * from /api/og with the same balance.
 *
 * Cache Components discipline: `searchParams` is per-request data, so
 * everything that reads it lives in an async component under Suspense; the
 * static frame streams immediately.
 */

function parseShared(raw: string | string[] | undefined): Money | null {
  if (typeof raw !== "string") return null;
  try {
    const amount = moneyFromString(raw);
    return amount.cents > 0n ? amount : null;
  } catch {
    return null;
  }
}

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const shared = parseShared((await searchParams).balance);
  const og = new URLSearchParams();
  if (shared !== null) og.set("balance", toDecimalString(shared));
  return {
    title: "What's your number? · Idle",
    description:
      "What idle checking cash forgoes in a year vs 13-week Treasury bills, at real rates.",
    openGraph: {
      images: [{ url: `/api/og?${og.toString()}`, width: 1200, height: 630 }],
    },
  };
}

export default function SharePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 py-12">
        <div className="flex items-center gap-2">
          <LogoMark className="h-5" />
          <span className="text-sm font-semibold tracking-tight">idle</span>
        </div>

        <Suspense fallback={<ShareSkeleton />}>
          <ShareContent searchParams={searchParams} />
        </Suspense>

        <p className="text-xs text-muted-foreground">
          Rates from the U.S. Treasury&apos;s latest 13-week bill auction,
          cached up to 6 hours.{" "}
          <Link
            href="/dashboard"
            className="underline underline-offset-4 hover:text-foreground"
          >
            See the full demo dashboard
          </Link>
          {" "}— simulated ledger, real market rates.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}

async function ShareContent({ searchParams }: { searchParams: SearchParams }) {
  const shared = parseShared((await searchParams).balance);
  const rates = await getCurrentRatesBundle();
  const bill = thirteenWeekBillYield(rates.auctions);
  const billStale = rates.stale.includes("13-week");
  const sharedLostCents =
    shared === null
      ? null
      : annualizedYieldLost(shared.cents, {
          billYieldPct: bill.beyPct,
          checkingYieldPct: CHECKING_APY_PCT,
        });

  return (
    <>
      {shared !== null && sharedLostCents !== null ? (
        <section aria-label="Shared yield-lost figure" className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">
            <MoneyText cents={shared.cents} className="text-current" /> sitting
            in checking forgoes
          </p>
          <p
            className="text-4xl font-semibold tracking-tight tabular-nums"
            data-testid="shared-number"
          >
            <MoneyText cents={sharedLostCents} />
          </p>
          <p className="text-sm text-muted-foreground">
            a year at {bill.beyPct}% (13-week T-bill, {bill.asOf} auction
            {billStale && ", out of date"}) vs {CHECKING_APY_PCT}% checking —
            computed from the latest auction we have, not when the link was
            made.
          </p>
        </section>
      ) : (
        <section className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            What&apos;s YOUR number?
          </h1>
          <p className="text-sm text-muted-foreground">
            Cash parked in a 0.01% checking account has a price. See what
            yours forgoes in a year at real Treasury bill rates.
          </p>
        </section>
      )}

      <Card size="sm">
        <CardContent>
          <YourNumber
            bill={bill}
            stale={billStale}
            initialInput={shared === null ? "" : toDecimalString(shared)}
          />
        </CardContent>
      </Card>
    </>
  );
}

/** The content's exact bones, so the streamed swap doesn't shift layout. */
function ShareSkeleton() {
  return (
    <>
      <section className="flex flex-col gap-1">
        <div className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-64" />
        </div>
        <div className="flex h-10 items-center">
          <Skeleton className="h-8 w-48" />
        </div>
        <div className="flex h-10 items-center">
          <Skeleton className="h-3.5 w-full max-w-md" />
        </div>
      </section>
      <Card size="sm">
        <CardContent>
          <div className="flex h-40 items-center">
            <Skeleton className="h-32 w-full max-w-56" />
          </div>
        </CardContent>
      </Card>
    </>
  );
}
