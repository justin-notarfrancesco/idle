"use client";

/**
 * The "new transfer" sheet. Its centerpiece is cutoff awareness: a live
 * countdown to the 2:00 PM ET same-day window, computed against the demo
 * clock and the real Federal Reserve calendar, with the expected settlement
 * date re-derived every second — when the cutoff passes while the sheet is
 * open, the date updates in place instead of lying by staleness.
 *
 * Submission drafts and submits through the real state machine as the active
 * persona, over the simulated network (so chaos mode can fail it — a failed
 * submission records nothing).
 */

import { ClockIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { MoneyText } from "@/components/money-text";
import { usePersona } from "@/components/personas";
import {
  chaosEnabled,
  commitOverNetwork,
  type SimulatedNetworkOptions,
} from "@/components/transfer-workflow";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ACCOUNTS,
  DUAL_APPROVAL_THRESHOLD_CENTS,
  INTERNAL_ACCOUNT_IDS,
  SWEEP_CUTOFF_ET,
  demoNow,
  selectBalances,
  useLedgerStore,
  type InternalAccountId,
} from "@/lib/ledger";
import { easternDate, easternInstant } from "@/lib/ledger/calendar";
import { effectiveSettlementDate, isBusinessDay, moneyFromString } from "@/lib/money";
import { cn } from "@/lib/utils";

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${iso}T00:00:00Z`));
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Cutoff facts for `now`: whether the same-day window is open, how long it
 * has left, and where money submitted right now would land.
 */
export function cutoffStatus(now: Date): {
  sameDayOpen: boolean;
  countdown: string | null;
  settlementDate: string;
} {
  const today = easternDate(now);
  const settlementDate = effectiveSettlementDate(now, SWEEP_CUTOFF_ET);
  const sameDayOpen = settlementDate === today;
  let countdown: string | null = null;
  if (sameDayOpen && isBusinessDay(today)) {
    const cutoff = easternInstant(today, SWEEP_CUTOFF_ET);
    const remainingMs = cutoff.getTime() - now.getTime();
    if (remainingMs > 0) {
      const totalSeconds = Math.floor(remainingMs / 1000);
      const h = Math.floor(totalSeconds / 3600);
      const m = Math.floor((totalSeconds % 3600) / 60);
      const s = totalSeconds % 60;
      countdown = h > 0 ? `${h}h ${pad(m)}m ${pad(s)}s` : `${m}m ${pad(s)}s`;
    }
  }
  return { sameDayOpen, countdown, settlementDate };
}

/** The banner itself, reused by the sheet; `now` ticks from the demo clock. */
export function CutoffBanner({ now }: { now: Date }) {
  const { sameDayOpen, countdown, settlementDate } = cutoffStatus(now);
  return (
    <div
      className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5"
      data-testid="cutoff-banner"
    >
      <ClockIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <div className="flex flex-col gap-0.5 text-[13px]">
        {sameDayOpen ? (
          <>
            <span>
              Submit by 2:00 PM ET for same-day processing —{" "}
              <span className="font-medium tabular-nums" data-testid="cutoff-countdown">
                {countdown}
              </span>{" "}
              left
            </span>
            <span className="text-xs text-muted-foreground">
              Expected settlement{" "}
              <span data-testid="expected-settlement">{formatDate(settlementDate)}</span>{" "}
              (today)
            </span>
          </>
        ) : (
          <>
            <span>Past today&apos;s 2:00 PM ET cutoff</span>
            <span className="text-xs text-muted-foreground">
              Expected settlement{" "}
              <span data-testid="expected-settlement">{formatDate(settlementDate)}</span>{" "}
              — next business day on the Federal Reserve calendar
            </span>
          </>
        )}
      </div>
    </div>
  );
}

type ParsedAmount =
  | { readonly state: "empty" }
  | { readonly state: "invalid" }
  | { readonly state: "ok"; readonly cents: bigint };

function parseAmount(input: string): ParsedAmount {
  if (input.trim() === "") return { state: "empty" };
  try {
    const amount = moneyFromString(input);
    return amount.cents <= 0n ? { state: "invalid" } : { state: "ok", cents: amount.cents };
  } catch {
    return { state: "invalid" };
  }
}

const selectClass =
  "h-9 w-full rounded-md border bg-transparent px-2.5 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export function TransferSheet({
  open,
  onClose,
  now,
  network,
}: {
  open: boolean;
  onClose: () => void;
  /** Ticking demo-clock instant driving the countdown. */
  now: Date;
  /** Injected in tests; the app passes chaos from the URL. */
  network?: SimulatedNetworkOptions;
}) {
  const persona = usePersona();
  const [fromId, setFromId] = useState<InternalAccountId>("operating");
  const [toId, setToId] = useState<InternalAccountId>("mmf");
  const [amountInput, setAmountInput] = useState("");
  const [memo, setMemo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const balances = selectBalances(useLedgerStore());
  const parsed = parseAmount(amountInput);
  const sameAccount = fromId === toId;
  const overdraws = parsed.state === "ok" && parsed.cents > balances[fromId];
  const needsSecondApprover =
    parsed.state === "ok" && parsed.cents > DUAL_APPROVAL_THRESHOLD_CENTS;
  const canSubmit =
    !submitting && !sameAccount && !overdraws && parsed.state === "ok" && memo.trim() !== "";

  async function submit() {
    if (!canSubmit || parsed.state !== "ok") return;
    setSubmitting(true);
    setError(null);
    const options = network ?? { chaos: chaosEnabled(window.location.search) };
    const outcome = await commitOverNetwork(() => {
      const state = useLedgerStore.getState();
      const instant = demoNow(state);
      const created = state.createTransfer(
        {
          fromAccountId: fromId,
          toAccountId: toId,
          amountCents: parsed.cents,
          memo: memo.trim(),
        },
        { actor: persona.email, now: instant },
      );
      if (!created.ok) return created;
      return state.advanceTransfer(created.value.transfer.id, "submit", {
        actor: persona.email,
        now: instant,
      });
    }, options);
    setSubmitting(false);
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }
    if (!outcome.value.ok) {
      setError(`Could not submit the transfer (${outcome.value.error.code})`);
      return;
    }
    setAmountInput("");
    setMemo("");
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="transfer-sheet">
        <DialogHeader>
          <DialogTitle>New transfer</DialogTitle>
          <DialogDescription>
            Moves money between Meridian&apos;s accounts through the approval
            workflow, as {persona.name} ({persona.role}).
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <CutoffBanner now={now} />

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted-foreground">From</span>
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value as InternalAccountId)}
                data-testid="sheet-from"
                className={selectClass}
              >
                {INTERNAL_ACCOUNT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {ACCOUNTS[id].displayName}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted-foreground">
                <MoneyText cents={balances[fromId]} className="text-current" /> available
              </span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted-foreground">To</span>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value as InternalAccountId)}
                data-testid="sheet-to"
                className={selectClass}
              >
                {INTERNAL_ACCOUNT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {ACCOUNTS[id].displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted-foreground">Amount</span>
            <div className="flex items-center gap-2">
              <span aria-hidden className="text-sm text-muted-foreground">
                $
              </span>
              <input
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                inputMode="decimal"
                placeholder="250,000"
                aria-invalid={parsed.state === "invalid" || overdraws}
                data-testid="sheet-amount"
                className="h-9 w-full rounded-md border bg-transparent px-3 text-sm tabular-nums shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-negative"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted-foreground">Memo</span>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="Why is this money moving?"
              data-testid="sheet-memo"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            />
          </label>

          <div aria-live="polite" className="flex min-h-4 flex-col gap-1 text-[13px]">
            {sameAccount && (
              <p className="text-negative">Choose two different accounts.</p>
            )}
            {parsed.state === "invalid" && (
              <p className="text-muted-foreground">
                Enter a dollar amount, like 250,000
              </p>
            )}
            {overdraws && (
              <p className="flex items-start gap-1.5 text-negative">
                <TriangleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                That is more than {ACCOUNTS[fromId].displayName} holds.
              </p>
            )}
            {needsSecondApprover && !overdraws && (
              <p className="text-muted-foreground" data-testid="sheet-dual-approval-note">
                Above $100k — a different persona must approve this transfer.
              </p>
            )}
            {error !== null && (
              <p className="text-negative" data-testid="sheet-error">
                {error}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={!canSubmit}
            data-testid="sheet-submit"
            className={cn(submitting && "animate-pulse")}
          >
            {submitting ? "Submitting…" : "Submit for approval"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
