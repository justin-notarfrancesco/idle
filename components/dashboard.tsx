"use client";

/**
 * The dashboard proper. Everything money-shaped is derived from the client
 * ledger store (balances are never stored — they're folded from the journal
 * on every render); the rates freshness stamp comes from the server-cached
 * bundle and quietly revalidates in the background.
 *
 * Loading discipline: until the store has rehydrated (or seeded on first
 * visit) the page renders skeletons with the exact bones of the final
 * layout — same heights, same grid — so content pops in without a pixel of
 * layout shift.
 */

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo } from "react";
import { AsOf } from "@/components/as-of";
import { CashChartSkeleton, type CashPoint } from "@/components/cash-chart";

// Everything below the fold that carries its own interaction code splits out
// of the critical chunk: the chart's hover/keyboard layer, the live yield
// counter (and its explainer popover), and the share widget. Their data
// waits on ledger hydration anyway, so the skeletons are the first paint
// either way — but the hero paints sooner for the code they no longer ship.
const CashChart = dynamic(
  () => import("@/components/cash-chart").then((m) => m.CashChart),
  { loading: () => <CashChartSkeleton height={CHART_HEIGHT} /> },
);
const YieldLostCounter = dynamic(
  () =>
    import("@/components/yield-lost-counter").then((m) => m.YieldLostCounter),
  {
    loading: () => (
      <>
        <div className="flex h-9 items-center">
          <Skeleton className="h-7 w-40" />
        </div>
        <div className="flex h-4 items-center">
          <Skeleton className="h-3 w-64" />
        </div>
      </>
    ),
  },
);
const YourNumber = dynamic(
  () => import("@/components/your-number").then((m) => m.YourNumber),
  {
    loading: () => (
      <div className="flex h-28 items-center">
        <Skeleton className="h-20 w-full max-w-56" />
      </div>
    ),
  },
);
import { LedgerRecoveryCard } from "@/components/ledger-recovery";
import { MoneyText } from "@/components/money-text";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
import { useLedger } from "@/components/use-ledger";
import {
  useRatesFreshness,
  type RatesFreshness,
} from "@/components/use-rates-freshness";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CHECKING_APY_PCT,
  dailyAccountBalances,
  monthToDateWindow,
  thirteenWeekBillYield,
  trailingYearWindow,
  yieldLost,
} from "@/lib/analysis";
import {
  ACCOUNTS,
  INTERNAL_ACCOUNT_IDS,
  selectBalances,
  selectTreasuryValue,
  type JournalEntry,
  type SeedRates,
} from "@/lib/ledger";
import { addDays, easternDate, easternInstant } from "@/lib/ledger/calendar";

/**
 * Total cash (all four internal accounts, treasury at cost — the journal's
 * own basis) per calendar day, gaps carried forward. The series is dense from
 * the first entry date through `through` (or the last entry date, whichever
 * is later) — the demo only posts entries up to its seed date, so without the
 * carry-forward the chart would freeze there while the wall clock moves on.
 * This is the series the chart plots, and its last point equals the hero
 * number by construction.
 */
export function dailyCashSeries(
  entries: readonly JournalEntry[],
  through?: string,
): CashPoint[] {
  if (entries.length === 0) return [];
  const deltaByDate = new Map<string, bigint>();
  for (const entry of entries) {
    let delta = deltaByDate.get(entry.date) ?? 0n;
    for (const line of entry.lines) {
      if (!(INTERNAL_ACCOUNT_IDS as readonly string[]).includes(line.accountId)) continue;
      // Internal accounts are all assets (debit-normal).
      delta += line.direction === "debit" ? line.amountCents : -line.amountCents;
    }
    deltaByDate.set(entry.date, delta);
  }
  const dates = [...deltaByDate.keys()].sort();
  const last =
    through !== undefined && through > dates[dates.length - 1]
      ? through
      : dates[dates.length - 1];
  const series: CashPoint[] = [];
  let running = 0n;
  for (let d = dates[0]; d <= last; d = addDays(d, 1)) {
    running += deltaByDate.get(d) ?? 0n;
    series.push({ date: d, cents: running });
  }
  return series;
}

const CHART_HEIGHT = 240;

export function Dashboard({
  rates,
  freshness: initialFreshness,
}: {
  rates: SeedRates;
  freshness: RatesFreshness;
}) {
  const { state, ready, health, recover } = useLedger(rates);
  const { freshness, refreshing } = useRatesFreshness(initialFreshness);

  const derived = useMemo(() => {
    if (!ready || state.seededAt === null) return null;
    const balances = selectBalances(state);
    const todayET = easternDate(new Date());
    const series = dailyCashSeries(state.entries, todayET);
    const total = series.length > 0 ? series[series.length - 1].cents : 0n;
    const thirtyDaysAgo = series.length > 31 ? series[series.length - 31].cents : null;
    const treasury = selectTreasuryValue(state, todayET);
    const openPositions = state.positions.filter((p) => p.status === "open").length;

    // Yield lost: full days through yesterday are folded once here; the
    // counter accrues today live on top (see YieldLostCounter).
    const bill = thirteenWeekBillYield(rates.auctions);
    const oppRates = { billYieldPct: bill.beyPct, checkingYieldPct: CHECKING_APY_PCT };
    const operating = dailyAccountBalances(state.entries, "operating", todayET);
    const yesterday = addDays(todayET, -1);
    const throughYesterday = (window: { from: string; to: string }) =>
      yieldLost(operating, oppRates, { from: window.from, to: yesterday });
    const lost = {
      mtdBaseCents: throughYesterday(monthToDateWindow(todayET)).lostCents,
      trailingYearBaseCents: throughYesterday(trailingYearWindow(todayET)).lostCents,
      balanceCents: operating.at(-1)?.cents ?? 0n,
      dayStartMs: easternInstant(todayET, "00:00").getTime(),
      rates: oppRates,
      bill,
    };
    return { balances, series, total, thirtyDaysAgo, treasury, openPositions, lost };
  }, [ready, state, rates.auctions]);

  const ratesSourceNote = (
    <p>
      Live market data — SOFR from FRED, T-bill auctions from the U.S.
      Treasury — fetched server-side and cached for up to 6 hours.
      {freshness.source !== "live" &&
        " Some figures currently come from a bundled snapshot."}
    </p>
  );

  if (health === "corrupt") {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-6 md:px-6 md:py-8">
        <LedgerRecoveryCard onReset={recover} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      {/* Hero: the one number this product exists to show. */}
      <section aria-label="Total cash position" className="flex flex-col gap-1">
        <div className="text-sm text-muted-foreground">Total cash position</div>
        {/* One persistent block for the hero number. While the ledger
            hydrates it shows masked money (not a gray bar): the page's
            largest text paints server-side, so LCP lands at first paint.
            The block itself must never be detached during the swap —
            replacing it would invalidate the LCP candidate and re-anchor
            LCP to the post-hydration paint — so only the inline children
            change. The mask uses the system font (no webfont repaint) and
            enough tracking to stay at least as wide as the real amount. */}
        <div className="relative text-[2rem]/10 font-semibold tracking-tight">
          <span
            className="tracking-[0.45em] text-muted-foreground/40 select-none"
            style={{ fontFamily: "ui-sans-serif, system-ui, sans-serif" }}
            aria-hidden="true"
          >
            $•,•••,•••.••
          </span>
          {derived !== null && (
            // Painted OVER the mask, not swapped in: unpainting the mask
            // would invalidate it as the LCP candidate and re-anchor LCP to
            // this post-hydration paint. The overlay is opaque and spans the
            // full row, so the visual result is identical to a swap.
            <span
              className="absolute inset-0 flex items-center bg-background"
              data-testid="total-cash"
            >
              {/* The hero traces to the books like every other number. */}
              <Link
                href="/activity"
                className="rounded decoration-muted-foreground/40 decoration-2 underline-offset-8 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                aria-label="Total cash position — view the activity that explains it"
              >
                <MoneyText cents={derived.total} />
              </Link>
            </span>
          )}
        </div>
        <div className="flex h-5 items-baseline gap-1.5 text-sm text-muted-foreground">
          {derived === null ? (
            <Skeleton className="h-3 w-40" />
          ) : (
            derived.thirtyDaysAgo !== null && (
              <>
                <MoneyText
                  cents={derived.total - derived.thirtyDaysAgo}
                  compact
                  signed
                  className="text-[13px]"
                />
                <span className="text-[13px]">vs 30 days ago</span>
              </>
            )
          )}
        </div>
      </section>

      {/* Per-account balances, derived from the journal. */}
      <section
        aria-label="Account balances"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {derived === null
          ? INTERNAL_ACCOUNT_IDS.map((id) => <StatCardSkeleton key={id} />)
          : INTERNAL_ACCOUNT_IDS.map((id) => (
              <StatCard
                key={id}
                label={ACCOUNTS[id].displayName}
                href={`/activity?account=${id}`}
                value={
                  <span data-testid={`card-${id}`}>
                    <MoneyText cents={derived.balances[id]} />
                  </span>
                }
                hint={
                  id === "treasury" ? (
                    <span>
                      {derived.openPositions} open ·{" "}
                      <MoneyText
                        cents={derived.treasury.accruedCents}
                        signed
                        compact
                        className="text-current"
                      />{" "}
                      accrued at market
                    </span>
                  ) : id === "mmf" ? (
                    <span>earning {rates.moneyMarketRatePct}% (SOFR)</span>
                  ) : undefined
                }
              />
            ))}
      </section>

      {/* Cash over time. */}
      <Card>
        <CardHeader>
          <CardTitle>Cash over time</CardTitle>
          <CardDescription>
            All accounts, daily, since the seed history begins
          </CardDescription>
        </CardHeader>
        <CardContent>
          {derived === null ? (
            <CashChartSkeleton height={CHART_HEIGHT} />
          ) : (
            <CashChart points={derived.series} height={CHART_HEIGHT} />
          )}
        </CardContent>
      </Card>

      {/* The yield-lost counter: what this cash is forgoing, accruing live. */}
      <Card size="sm">
        <CardContent
          className="flex min-h-16 flex-col justify-center gap-1"
          data-testid="yield-lost-slot"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-muted-foreground">
              Yield lost to idle cash
            </span>
            <AsOf
              value={freshness.fetchedAt}
              refreshing={refreshing}
              source={ratesSourceNote}
              prefix="rates as of"
            />
          </div>
          {derived === null ? (
            <>
              <div className="flex h-9 items-center">
                <Skeleton className="h-7 w-40" />
              </div>
              <div className="flex h-4 items-center">
                <Skeleton className="h-3 w-64" />
              </div>
            </>
          ) : (
            <YieldLostCounter {...derived.lost} />
          )}
        </CardContent>
      </Card>

      {/* The share hook: the same math on the reader's own balance. */}
      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-sm">What&apos;s YOUR number?</CardTitle>
          <CardDescription>
            The same math on your balance — share the damage
          </CardDescription>
        </CardHeader>
        <CardContent>
          {derived === null ? (
            <div className="flex h-28 items-center">
              <Skeleton className="h-20 w-full max-w-56" />
            </div>
          ) : (
            <YourNumber bill={derived.lost.bill} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
