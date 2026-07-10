import type { Metadata } from "next";
import { LandmarkIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Treasury · Idle" };

/** Placeholder destination — the T-bill ladder view is a later build. */
export default function TreasuryPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="text-lg font-semibold tracking-tight">Treasury</h1>
      <Card className="border-dashed bg-transparent shadow-none ring-0 border">
        <CardContent className="flex min-h-48 flex-col items-center justify-center gap-2 text-center">
          <LandmarkIcon className="size-5 text-muted-foreground" />
          <p className="text-sm font-medium">The T-bill ladder lives here soon</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Open positions, accrued interest marked to model, and new
            purchases priced from live auction rates.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
