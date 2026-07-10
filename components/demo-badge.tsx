"use client";

/**
 * The persistent honesty marker: a quiet badge in the top bar that opens the
 * "what's real vs simulated" modal. It never leaves the screen — a demo that
 * looks this much like a bank owes the viewer a one-click explanation.
 */

import { InfoIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function DemoBadge() {
  return (
    <Dialog>
      <DialogTrigger
        data-testid="demo-badge"
        className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <InfoIcon className="size-3" />
        <span className="max-sm:hidden">Demo — simulated ledger, live market rates</span>
        <span className="sm:hidden">Demo</span>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>About this demo</DialogTitle>
          <DialogDescription>
            Idle looks like a treasury product, but it moves no money. Here is
            exactly where the line sits.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 text-sm">
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">Real: the market data</h3>
            <p className="text-muted-foreground">
              Interest rates are live public data — SOFR and the effective fed
              funds rate from FRED, T-bill auction results and the daily yield
              curve from the U.S. Treasury. They are fetched server-side and
              cached for up to six hours; each figure shows its own
              &ldquo;as of&rdquo; date.
            </p>
          </section>
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">Simulated: everything else</h3>
            <p className="text-muted-foreground">
              Meridian Robotics is fictional. Its accounts, balances,
              transfers, and T-bill positions come from a deterministic
              double-entry ledger seeded in your browser and stored locally —
              about six months of plausible startup history, priced from the
              real rates above. Nothing leaves your machine, and no real
              accounts exist.
            </p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
