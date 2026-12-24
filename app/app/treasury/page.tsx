import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, LandmarkIcon, SparklesIcon } from "lucide-react";
import { RealLadderPlanner } from "@/components/bank/real-ladder-planner";
import { WorkspaceEmpty } from "@/components/workspace-empty";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { idleCashInsights } from "@/lib/bank";
import { getBankDataForOrg } from "@/lib/bank/server";
import { getEntitlementsForOrg } from "@/lib/billing/server";
import { getOrgContext } from "@/lib/orgs/server";
import { getCurrentRatesBundle } from "@/lib/rates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Treasury · Idle" };

/**
 * The workspace Treasury page: the T-bill ladder planner running on the
 * org's real connected-bank cash. Planning is the whole surface — execution
 * requires a licensed broker-dealer partner and stays demo-only until one
 * exists (docs/compliance.md). The plan gate is enforced here, server-side:
 * ladder planning on real balances is a Growth entitlement
 * (`realBalanceLadder`), never a hidden button.
 */
export default async function WorkspaceTreasuryPage() {
  const context = await getOrgContext();
  if (context === null) return null; // unreachable behind auth.protect()

  const header = (
    <header className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold tracking-tight">Treasury</h1>
      <p className="text-sm text-muted-foreground">
        Ladder planning on your connected cash, priced from U.S. Treasury
        auctions.
      </p>
    </header>
  );

  if (context.active === null) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
        {header}
        <WorkspaceEmpty
          icon={LandmarkIcon}
          title="No organization yet"
          description="Create your organization (or accept an invitation) on the overview page, then connect a bank account to plan against real balances."
          action={
            <Link
              href="/app"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              Go to overview
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          }
        />
      </div>
    );
  }

  const orgId = context.active.orgId;
  const [bank, rates, entitlements] = await Promise.all([
    getBankDataForOrg(orgId),
    getCurrentRatesBundle(),
    getEntitlementsForOrg(orgId),
  ]);
  const insights = idleCashInsights(bank.items, bank.transactions, rates.auctions);
  const hasBalances = insights.lost !== null && insights.idleCashCents > 0n;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
      {header}

      {!hasBalances ? (
        <Card>
          <CardHeader>
            <CardTitle>Connect an account to plan with real numbers</CardTitle>
            <CardDescription>
              Once a bank account is connected (read-only, via Plaid), the
              ladder planner runs on your actual idle cash. Until then, the
              demo runs the same planner on a sample company.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link
              href="/app"
              className={cn(buttonVariants({ size: "sm" }))}
            >
              Connect an account
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
            <Link
              href="/treasury#ladder"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              See it in the demo
            </Link>
          </CardContent>
        </Card>
      ) : !entitlements.realBalanceLadder ? (
        <Card data-testid="ladder-upgrade-gate">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SparklesIcon aria-hidden className="size-4 text-muted-foreground" />
              Ladder planning on real balances is a Growth feature
            </CardTitle>
            <CardDescription>
              Starter includes read-only balances and the yield-lost counter on
              your real cash. Growth adds the ladder planner running on those
              balances — the same planner the demo runs on sample data.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link
              href="/app/organization"
              className={cn(buttonVariants({ size: "sm" }))}
            >
              Upgrade to Growth
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
            <Link
              href="/treasury#ladder"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              Try it in the demo
            </Link>
          </CardContent>
        </Card>
      ) : (
        <RealLadderPlanner
          auctions={rates.auctions}
          cashCents={insights.idleCashCents}
          burnCents={insights.burnCents}
          todayET={insights.todayET}
        />
      )}

      <section aria-label="Positions" className="flex flex-col gap-3">
        <WorkspaceEmpty
          icon={LandmarkIcon}
          title="No positions yet"
          description="Executing T-bill purchases requires a licensed broker-dealer partner, which is on the roadmap — planning is live today, execution isn't. Positions will live here, priced from U.S. Treasury rates."
          action={
            <Link
              href="/treasury"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              See positions in the demo
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          }
        />
      </section>
    </div>
  );
}
