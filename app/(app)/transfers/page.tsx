import type { Metadata } from "next";
import { ArrowLeftRightIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Transfers · Idle" };

/** Placeholder destination — the transfer workflow UI is a later build. */
export default function TransfersPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="text-lg font-semibold tracking-tight">Transfers</h1>
      <Card className="border-dashed bg-transparent shadow-none ring-0 border">
        <CardContent className="flex min-h-48 flex-col items-center justify-center gap-2 text-center">
          <ArrowLeftRightIcon className="size-5 text-muted-foreground" />
          <p className="text-sm font-medium">Move money between accounts</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Drafts, approvals, and the 2 PM ET sweep cutoff — the full state
            machine already runs underneath; its UI arrives next.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
