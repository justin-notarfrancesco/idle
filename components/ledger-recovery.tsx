"use client";

/**
 * What a page shows when the persisted ledger fails its health check: name
 * the problem plainly, explain the consequence of the fix, and make the fix
 * one deliberate click. The broken blob is never discarded silently — the
 * reset only happens here, at the user's hand.
 */

import { TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function LedgerRecoveryCard({ onReset }: { onReset: () => void }) {
  return (
    <Card className="mx-auto w-full max-w-lg" data-testid="ledger-recovery">
      <CardContent className="flex flex-col items-start gap-3 py-6">
        <div className="flex items-center gap-2 text-sm font-medium">
          <TriangleAlertIcon className="size-4 text-negative" aria-hidden="true" />
          Saved demo data can&apos;t be read
        </div>
        <p className="text-sm text-muted-foreground">
          The simulated ledger stored in this browser is corrupted and can&apos;t
          be loaded. Resetting regenerates the demo — about six months of
          Meridian Robotics history, priced from today&apos;s live rates. The
          broken data is discarded only when you reset.
        </p>
        <Button size="sm" onClick={onReset} data-testid="ledger-recovery-reset">
          Reset the demo
        </Button>
      </CardContent>
    </Card>
  );
}
