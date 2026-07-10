"use client";

/**
 * Read-only transfer list — where the ladder builder's draft batch lands.
 * Rows come straight from the store, newest first; the full workflow UI
 * (submit, approve, settle) is a later build, so this view only reports.
 */

import { useMemo } from "react";
import { MoneyText } from "@/components/money-text";
import { useLedger } from "@/components/use-ledger";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ACCOUNTS, type SeedRates, type Transfer, type TransferStatus } from "@/lib/ledger";

const STATUS_LABEL: Record<TransferStatus, string> = {
  draft: "Draft",
  pending_approval: "Pending approval",
  approved: "Approved",
  processing: "Processing",
  settled: "Settled",
  rejected: "Rejected",
  failed: "Failed",
};

const STATUS_VARIANT: Record<
  TransferStatus,
  "default" | "secondary" | "destructive" | "outline"
> = {
  draft: "outline",
  pending_approval: "secondary",
  approved: "secondary",
  processing: "default",
  settled: "default",
  rejected: "destructive",
  failed: "destructive",
};

export function TransfersView({ rates }: { rates: SeedRates }) {
  const { state, ready } = useLedger(rates);

  const transfers = useMemo<readonly Transfer[]>(
    () =>
      Object.values(state.transfers).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    [state.transfers],
  );

  if (!ready || state.seededAt === null) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>All transfers</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>All transfers</CardTitle>
        <CardDescription>
          <span data-testid="transfers-count">{transfers.length}</span> transfers —
          drafts wait here until the approval workflow ships; nothing settles
          from this page yet.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y" data-testid="transfers-list">
          {transfers.map((transfer) => (
            <li
              key={transfer.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0"
              data-testid="transfer-row"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm font-medium">{transfer.memo}</span>
                <span className="text-xs text-muted-foreground">
                  {ACCOUNTS[transfer.fromAccountId].displayName} →{" "}
                  {ACCOUNTS[transfer.toAccountId].displayName} · created{" "}
                  {transfer.createdAt.slice(0, 10)}
                  {transfer.expectedSettlementDate !== undefined &&
                    transfer.status !== "settled" &&
                    ` · settles ${transfer.expectedSettlementDate}`}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm tabular-nums">
                  <MoneyText cents={transfer.amountCents} />
                </span>
                <Badge variant={STATUS_VARIANT[transfer.status]}>
                  {STATUS_LABEL[transfer.status]}
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
