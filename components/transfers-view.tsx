"use client";

/**
 * The transfers queue: every transfer in the ledger, grouped by where the
 * state machine says it stands — needs approval, processing, settled,
 * rejected/failed. Nothing here invents state: rows are the store's
 * transfers, timestamps come from the audit log, and every button calls a
 * machine transition.
 *
 * Approvals are optimistic: the row moves to its hoped-for group while the
 * simulated request is in flight (marked "confirming"), and jumps back with
 * an error if the request fails — under `?chaos=1` one in five requests
 * does, which is the honest way to demo the rollback. The ledger itself only
 * ever mutates after the request succeeds (see transfer-workflow.ts), so a
 * rollback is a UI reversion, never a ledger correction.
 *
 * The dual-approval rule renders as a disabled button with the reason next
 * to it — hiding the button would misrepresent what the machine allows.
 */

import { PlusIcon, ZapIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { trackFunnelEvent } from "@/components/analytics";
import { LedgerRecoveryCard } from "@/components/ledger-recovery";
import { MoneyText } from "@/components/money-text";
import { personaByEmail, usePersona } from "@/components/personas";
import { TransferDetailDialog } from "@/components/transfer-detail";
import { TransferSheet } from "@/components/transfer-sheet";
import {
  chaosEnabled,
  commitOverNetwork,
  CHAOS_FAILURE_RATE,
} from "@/components/transfer-workflow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useDemoNow } from "@/components/use-demo-clock";
import { useLedger } from "@/components/use-ledger";
import { useSeedRates } from "@/components/rates-provider";
import {
  ACCOUNTS,
  demoNow,
  requiresSecondApprover,
  useLedgerStore,
  type Transfer,
  type TransferError,
  type TransferResult,
  type TransferStatus,
} from "@/lib/ledger";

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

type GroupId = "needs_approval" | "processing" | "settled" | "closed";

const GROUPS: readonly { id: GroupId; title: string; description: string }[] = [
  {
    id: "needs_approval",
    title: "Needs approval",
    description: "Waiting on an approver before any money is committed",
  },
  {
    id: "processing",
    title: "Processing",
    description: "Approved and initiated — settles on the expected date",
  },
  { id: "settled", title: "Settled", description: "Money moved; journal entry posted" },
  {
    id: "closed",
    title: "Rejected & failed",
    description: "Terminal — these never moved money",
  },
];

function groupOf(status: TransferStatus): GroupId {
  switch (status) {
    case "draft":
    case "pending_approval":
      return "needs_approval";
    case "approved":
    case "processing":
      return "processing";
    case "settled":
      return "settled";
    case "rejected":
    case "failed":
      return "closed";
  }
}

/** Typed machine errors → sentences a CFO would accept. */
function describeError(error: TransferError): string {
  switch (error.code) {
    case "self_approval":
      return "You submitted this transfer — a different approver is required above $100k.";
    case "insufficient_funds":
      return `${ACCOUNTS[error.accountId].displayName} doesn't have enough available to cover this.`;
    case "not_yet_settleable":
      return `Settles ${error.expectedSettlementDate} — the demo clock is still on ${error.easternDate}.`;
    case "illegal_transition":
      return `Can't ${error.action} a transfer that is ${STATUS_LABEL[error.status].toLowerCase()}.`;
    case "transfer_not_found":
      return "This transfer no longer exists — reset the demo if the ledger looks wrong.";
    case "forbidden":
      return "Your role is view-only — ask an owner or admin to move money.";
    case "same_account":
    case "unknown_account":
    case "invalid_amount":
      return "The transfer request itself is invalid.";
  }
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(new Date(`${iso}T00:00:00Z`));
}

function actorName(email: string | undefined): string | undefined {
  if (email === undefined) return undefined;
  return personaByEmail(email)?.name ?? email;
}

/** The query string never changes without a navigation — nothing to watch. */
function subscribeNever(): () => void {
  return () => {};
}

export function TransfersView() {
  const rates = useSeedRates();
  const { state, ready, health, recover } = useLedger(rates);
  const persona = usePersona();
  const now = useDemoNow(ready);
  // The hidden demo flag lives in the URL; the server snapshot is false so
  // prerendered HTML is flag-independent and hydration reconciles cleanly.
  const chaos = useSyncExternalStore(
    subscribeNever,
    () => chaosEnabled(window.location.search),
    () => false,
  );

  // Optimistic display state: transfer id → status the row shows while its
  // request is in flight. Cleared on commit (store catches up) or rollback.
  const [optimistic, setOptimistic] = useState<Readonly<Record<string, TransferStatus>>>(
    {},
  );
  const [rowErrors, setRowErrors] = useState<Readonly<Record<string, string>>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Deep link: /transfers?detail=tr:7 (the Activity page links here) opens
  // that transfer's timeline once the ledger is ready. Closing strips the
  // param so the dialog doesn't reopen on the next render.
  const urlDetailId = useSearchParams().get("detail");
  const openDetailId = detailId ?? (ready ? urlDetailId : null);

  function closeDetail(): void {
    setDetailId(null);
    if (urlDetailId !== null) {
      window.history.replaceState(null, "", "/transfers");
    }
  }

  const transfers = useMemo<readonly Transfer[]>(
    () =>
      Object.values(state.transfers).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.transfers],
  );

  const grouped = useMemo(() => {
    const map: Record<GroupId, Transfer[]> = {
      needs_approval: [],
      processing: [],
      settled: [],
      closed: [],
    };
    for (const transfer of transfers) {
      map[groupOf(optimistic[transfer.id] ?? transfer.status)].push(transfer);
    }
    return map;
  }, [transfers, optimistic]);

  /**
   * Run one workflow step optimistically: show `hopedStatus` immediately,
   * commit over the simulated network, roll the row back on failure.
   */
  async function runStep(
    id: string,
    hopedStatus: TransferStatus,
    mutate: () => TransferResult,
  ): Promise<void> {
    const omit = <T,>(record: Readonly<Record<string, T>>): Record<string, T> => {
      const { [id]: dropped, ...rest } = record;
      void dropped;
      return rest;
    };
    setRowErrors(omit);
    setOptimistic((prev) => ({ ...prev, [id]: hopedStatus }));
    const outcome = await commitOverNetwork(mutate, { chaos });
    setOptimistic(omit);
    if (!outcome.ok) {
      setRowErrors((prev) => ({ ...prev, [id]: outcome.message }));
      return;
    }
    const result = outcome.value;
    if (!result.ok) {
      const message = describeError(result.error);
      setRowErrors((prev) => ({ ...prev, [id]: message }));
    }
  }

  function approve(id: string): void {
    void runStep(id, "processing", () => {
      const store = useLedgerStore.getState();
      const instant = demoNow(store);
      const approved = store.advanceTransfer(id, "approve", {
        actor: persona.email,
        now: instant,
      });
      if (!approved.ok) return approved;
      // Completing the maker-checker loop is the demo's second engagement
      // signal (no ids or amounts — just that it happened).
      trackFunnelEvent("demo_transfer_approved");
      // Approval immediately hands off to the payment rail — one user action,
      // two machine transitions, both audited.
      return store.advanceTransfer(id, "initiate", {
        actor: persona.email,
        now: instant,
      });
    });
  }

  function submitDraft(id: string): void {
    void runStep(id, "pending_approval", () => {
      const store = useLedgerStore.getState();
      return store.advanceTransfer(id, "submit", {
        actor: persona.email,
        now: demoNow(store),
      });
    });
  }

  function reject(id: string, reason: string): void {
    setRejectingId(null);
    void runStep(id, "rejected", () => {
      const store = useLedgerStore.getState();
      return store.advanceTransfer(id, "reject", {
        actor: persona.email,
        now: demoNow(store),
        reason: reason.trim() === "" ? "No reason given" : reason.trim(),
      });
    });
  }

  if (health === "corrupt") {
    return <LedgerRecoveryCard onReset={recover} />;
  }

  if (!ready || state.seededAt === null) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Transfers</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <span data-testid="transfers-count">{transfers.length}</span> transfers ·
          acting as {persona.name} ({persona.role})
        </p>
        <div className="flex items-center gap-2">
          {chaos && (
            <Badge variant="destructive" data-testid="chaos-badge">
              <ZapIcon className="size-3" /> chaos: {Math.round(CHAOS_FAILURE_RATE * 100)}%
              of requests fail
            </Badge>
          )}
          <Button
            size="sm"
            onClick={() => setSheetOpen(true)}
            disabled={now === null}
            data-testid="new-transfer"
          >
            <PlusIcon data-icon="inline-start" /> New transfer
          </Button>
        </div>
      </div>

      {transfers.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No transfers yet. Draft one here, or build a T-bill ladder from the
            Treasury page.
          </CardContent>
        </Card>
      )}

      {GROUPS.map((group) => {
        const rows = grouped[group.id];
        if (rows.length === 0) return null;
        return (
          <Card key={group.id} data-testid={`group-${group.id}`}>
            <CardHeader>
              <CardTitle className="flex items-baseline gap-2 text-base">
                {group.title}
                <span className="text-sm font-normal text-muted-foreground">
                  {rows.length}
                </span>
              </CardTitle>
              <CardDescription>{group.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col divide-y">
                {rows.map((transfer) => (
                  <TransferRow
                    key={transfer.id}
                    transfer={transfer}
                    displayStatus={optimistic[transfer.id] ?? transfer.status}
                    confirming={optimistic[transfer.id] !== undefined}
                    error={rowErrors[transfer.id]}
                    personaEmail={persona.email}
                    rejecting={rejectingId === transfer.id}
                    onApprove={() => approve(transfer.id)}
                    onSubmit={() => submitDraft(transfer.id)}
                    onRejectStart={() => setRejectingId(transfer.id)}
                    onRejectCancel={() => setRejectingId(null)}
                    onReject={(reason) => reject(transfer.id, reason)}
                    onOpenDetail={() => setDetailId(transfer.id)}
                  />
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}

      <TransferDetailDialog
        transfer={openDetailId === null ? null : (state.transfers[openDetailId] ?? null)}
        auditLog={state.auditLog}
        onClose={closeDetail}
      />
      {now !== null && (
        <TransferSheet open={sheetOpen} onClose={() => setSheetOpen(false)} now={now} />
      )}
    </div>
  );
}

function TransferRow({
  transfer,
  displayStatus,
  confirming,
  error,
  personaEmail,
  rejecting,
  onApprove,
  onSubmit,
  onRejectStart,
  onRejectCancel,
  onReject,
  onOpenDetail,
}: {
  transfer: Transfer;
  displayStatus: TransferStatus;
  confirming: boolean;
  error: string | undefined;
  personaEmail: string;
  rejecting: boolean;
  onApprove: () => void;
  onSubmit: () => void;
  onRejectStart: () => void;
  onRejectCancel: () => void;
  onReject: (reason: string) => void;
  onOpenDetail: () => void;
}) {
  const [reason, setReason] = useState("");
  const selfApprovalBlocked =
    transfer.status === "pending_approval" &&
    requiresSecondApprover(transfer) &&
    transfer.submittedBy === personaEmail;
  const showApprovalActions = transfer.status === "pending_approval" && !confirming;

  return (
    <li
      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
      data-testid="transfer-row"
      data-transfer-id={transfer.id}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={onOpenDetail}
          className="flex min-w-0 cursor-pointer flex-col gap-0.5 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          data-testid="transfer-open-detail"
        >
          <span className="truncate text-sm font-medium underline-offset-2 hover:underline">
            {transfer.memo}
          </span>
          <span className="text-xs text-muted-foreground">
            {ACCOUNTS[transfer.fromAccountId].displayName} →{" "}
            {ACCOUNTS[transfer.toAccountId].displayName}
            {transfer.submittedBy !== undefined &&
              ` · by ${actorName(transfer.submittedBy)}`}
            {transfer.expectedSettlementDate !== undefined &&
              displayStatus === "processing" &&
              ` · settles ${formatDate(transfer.expectedSettlementDate)}`}
            {transfer.settledAt !== undefined &&
              displayStatus === "settled" &&
              ` · settled ${formatDate(transfer.settledAt.slice(0, 10))}`}
          </span>
        </button>
        <div className="flex items-center gap-3">
          <span className="text-sm tabular-nums">
            <MoneyText cents={transfer.amountCents} />
          </span>
          <Badge variant={STATUS_VARIANT[displayStatus]}>
            {STATUS_LABEL[displayStatus]}
            {confirming && "…"}
          </Badge>
        </div>
      </div>

      {confirming && (
        <p className="text-xs text-muted-foreground" data-testid="row-confirming">
          Confirming with the (simulated) bank…
        </p>
      )}

      {showApprovalActions && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={onApprove}
            disabled={selfApprovalBlocked}
            data-testid="approve-transfer"
          >
            Approve
          </Button>
          {!rejecting && (
            <Button
              size="sm"
              variant="outline"
              onClick={onRejectStart}
              data-testid="reject-transfer"
            >
              Reject
            </Button>
          )}
          {selfApprovalBlocked && (
            <span
              className="text-xs text-muted-foreground"
              data-testid="self-approval-explanation"
            >
              You submitted this transfer — above $100k a second approver is
              required. Switch personas (top right) to approve it.
            </span>
          )}
        </div>
      )}

      {rejecting && !confirming && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onReject(reason);
          }}
        >
          <input
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for rejecting"
            data-testid="reject-reason"
            className="h-8 w-64 max-w-full rounded-md border bg-transparent px-2.5 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
          <Button size="sm" variant="destructive" type="submit" data-testid="reject-confirm">
            Reject transfer
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={onRejectCancel}>
            Cancel
          </Button>
        </form>
      )}

      {transfer.status === "draft" && !confirming && (
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={onSubmit} data-testid="submit-draft">
            Submit for approval
          </Button>
        </div>
      )}

      {error !== undefined && (
        <p className="text-xs text-negative" role="alert" data-testid="row-error">
          {error}
        </p>
      )}
    </li>
  );
}
