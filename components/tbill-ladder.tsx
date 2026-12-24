"use client";

/**
 * The demo's T-bill ladder builder — the Treasury page's centerpiece
 * interaction. The allocation UI itself lives in
 * `components/ladder-planner.tsx` (shared with the workspace's real-balance
 * planner); this wrapper feeds it the demo ledger's Operating balance and
 * burn, and owns the one thing only the demo may do: **execute**.
 *
 * "Build ladder" drafts and submits one transfer per rung through the real
 * state machine (Operating → Treasury), each carrying its bill intent — the
 * term, CUSIP, and face value the settlement will turn into a position —
 * then routes to the Transfers page where the approval workflow takes over.
 */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { trackFunnelEvent } from "@/components/analytics";
import { LadderPlanner, type LadderPlannerState } from "@/components/ladder-planner";
import { LedgerRecoveryCard } from "@/components/ledger-recovery";
import { usePersona } from "@/components/personas";
import { useLedger } from "@/components/use-ledger";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSeedRates } from "@/components/rates-provider";
import { monthlyBurnCents } from "@/lib/analysis";
import { demoNow, selectBalances } from "@/lib/ledger";
import { easternDate } from "@/lib/ledger/calendar";
import { formatCents } from "@/lib/money";

export function TBillLadder() {
  const rates = useSeedRates();
  const router = useRouter();
  const { state, ready, health, recover } = useLedger(rates);
  const persona = usePersona();
  const [buildError, setBuildError] = useState<string | null>(null);

  const derived = useMemo(() => {
    // Gated on hydration, so the clock is only read client-side — never
    // during prerender (the same discipline as the dashboard).
    if (!ready || state.seededAt === null) return null;
    const todayET = easternDate(new Date());
    return {
      todayET,
      operatingCents: selectBalances(state).operating,
      burnCents: monthlyBurnCents(state.entries, todayET),
    };
  }, [ready, state]);

  function buildLadder({ plan, canBuild }: LadderPlannerState) {
    if (!canBuild) return;
    const instant = demoNow(state);
    for (const rung of plan.rungs) {
      const created = state.createTransfer(
        {
          fromAccountId: "operating",
          toAccountId: "treasury",
          amountCents: rung.allocatedCents,
          memo: `T-bill ladder — ${rung.term} ${rung.cusip}: face ${formatCents(rung.faceValueCents)} at ${rung.investmentRatePct}%`,
          bill: {
            term: rung.term,
            cusip: rung.cusip,
            faceValueCents: rung.faceValueCents,
            discountRate: rung.discountRatePct,
            investmentRate: rung.investmentRatePct,
          },
        },
        { actor: persona.email, now: instant },
      );
      if (!created.ok) {
        setBuildError(`Could not draft the ${rung.term} transfer (${created.error.code})`);
        return;
      }
      const submitted = state.advanceTransfer(created.value.transfer.id, "submit", {
        actor: persona.email,
        now: instant,
      });
      if (!submitted.ok) {
        setBuildError(
          `Could not submit the ${rung.term} transfer (${submitted.error.code})`,
        );
        return;
      }
    }
    // The demo's core engagement moment — rung count only, never amounts
    // (the traction metric behind docs/pitch.md).
    trackFunnelEvent("demo_ladder_built", { rungs: plan.rungs.length });
    router.push("/transfers");
  }

  if (health === "corrupt") {
    return <LedgerRecoveryCard onReset={recover} />;
  }

  if (derived === null) {
    return (
      <Card data-testid="tbill-ladder">
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-9 w-full max-w-md" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <LadderPlanner
      auctions={rates.auctions}
      cashCents={derived.operatingCents}
      burnCents={derived.burnCents}
      todayET={derived.todayET}
      cashNoun="operating"
      title="Build a T-bill ladder"
      description="Split idle operating cash across the six bill maturities, priced from each term's latest auction. Drag a handle, use arrow keys on it, or type a percentage — same result."
      footer={(state) => (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {buildError !== null && (
            <p className="text-[13px] text-negative">{buildError}</p>
          )}
          <Button
            onClick={() => buildLadder(state)}
            disabled={!state.canBuild}
            data-testid="build-ladder"
          >
            Build ladder — submit {state.plan.rungs.length || "the"} transfer
            {state.plan.rungs.length === 1 ? "" : "s"} for approval
          </Button>
        </div>
      )}
    />
  );
}
