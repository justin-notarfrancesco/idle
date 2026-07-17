"use client";

/**
 * The workspace's ladder planner: the shared allocation UI running on real
 * connected-bank cash. Planning only, by design and by law — Idle has no
 * broker-dealer partner, so nothing here can execute a purchase
 * (docs/compliance.md keeps that gate). The footer says exactly that and
 * points at the demo, where the full workflow runs on simulated money.
 */

import Link from "next/link";
import { ArrowRightIcon, InfoIcon } from "lucide-react";
import { LadderPlanner } from "@/components/ladder-planner";
import type { BillAuction } from "@/lib/rates/types";

export function RealLadderPlanner({
  auctions,
  cashCents,
  burnCents,
  todayET,
}: {
  auctions: readonly BillAuction[];
  cashCents: bigint;
  burnCents: bigint;
  todayET: string;
}) {
  return (
    <LadderPlanner
      auctions={auctions}
      cashCents={cashCents}
      burnCents={burnCents}
      todayET={todayET}
      cashNoun="connected cash"
      title="Plan a T-bill ladder"
      description="Split your connected idle cash across the six bill maturities, priced from each term's latest auction. Drag a handle, use arrow keys on it, or type a percentage — same result."
      footer={() => (
        <div
          className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground"
          data-testid="plan-only-note"
        >
          <span className="flex items-start gap-1.5">
            <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Planning only — executing purchases requires a licensed
              broker-dealer partner, which is on the roadmap.
            </span>
          </span>
          <Link
            href="/treasury#ladder"
            className="inline-flex items-center gap-1 underline decoration-border underline-offset-4 hover:text-foreground"
          >
            Try the full workflow in the demo
            <ArrowRightIcon aria-hidden className="size-3.5" />
          </Link>
        </div>
      )}
    />
  );
}
