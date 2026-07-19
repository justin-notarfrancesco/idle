"use client";

/**
 * Transfer detail: a vertical timeline of the state machine's path.
 *
 * Completed steps are timestamped **from the audit log** — the transition
 * events the machine emitted — never re-derived or approximated. Future
 * steps render hollow and dashed so what has happened and what is merely
 * expected can never be confused; the expected-settlement step carries a
 * date but no time because a settlement date is a banking day, not an
 * instant. Terminal failures (rejected / failed) replace the rest of the
 * path rather than sitting alongside it.
 */

import Link from "next/link";
import { MoneyText } from "@/components/money-text";
import { personaByEmail } from "@/components/personas";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ACCOUNTS,
  requiresSecondApprover,
  type AuditEvent,
  type Transfer,
} from "@/lib/ledger";
import { cn } from "@/lib/utils";

/** "Jul 10, 2026, 9:41 AM ET" — audit instants shown on the ET wall clock. */
// Date and time joined by hand — ICU's date-time glue varies between server
// and browser (see the note in as-of.tsx).
function formatInstant(iso: string): string {
  const instant = new Date(iso);
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(instant);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
  return `${date}, ${time} ET`;
}

/** "Jul 13, 2026" — calendar dates (settlement) carry no time. */
function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** Actor rendered as a persona name when it is one, else verbatim. */
function actorLabel(actor: string | undefined): string | undefined {
  if (actor === undefined) return undefined;
  const persona = personaByEmail(actor);
  return persona ? `${persona.name} (${persona.role})` : actor;
}

interface TimelineStep {
  readonly key: string;
  readonly label: string;
  /** ISO instant from the audit log; undefined = the step hasn't happened. */
  readonly at?: string;
  /** Calendar-date step (expected settlement) instead of an instant. */
  readonly dateOnly?: string;
  readonly actor?: string;
  readonly detail?: string;
  readonly tone?: "negative";
}

/**
 * The transition events the machine wrote for this transfer, in order. The
 * machine's descriptions are stable ("… approved by …"), so matching on them
 * reads the log rather than duplicating it.
 */
function transitionEvents(
  transfer: Transfer,
  auditLog: readonly AuditEvent[],
): readonly AuditEvent[] {
  return auditLog.filter(
    (event) => event.refId === transfer.id && event.kind === "transfer_transition",
  );
}

function findEvent(
  events: readonly AuditEvent[],
  needle: string,
): AuditEvent | undefined {
  return events.find((event) => event.description.includes(needle));
}

export function timelineSteps(
  transfer: Transfer,
  auditLog: readonly AuditEvent[],
): readonly TimelineStep[] {
  const events = transitionEvents(transfer, auditLog);
  const submitted = findEvent(events, " submitted for approval");
  const approved = findEvent(events, " approved by ");
  const initiated = findEvent(events, " initiated by ");
  const settled = findEvent(events, " settled on ");
  const rejected = findEvent(events, " rejected by ");
  const failed = findEvent(events, " failed: ");

  const steps: TimelineStep[] = [
    {
      key: "initiated",
      label: "Initiated",
      at: submitted?.timestamp ?? transfer.createdAt,
      actor: actorLabel(submitted?.actor ?? transfer.submittedBy),
      detail: requiresSecondApprover(transfer)
        ? "Above $100k — requires a second approver"
        : undefined,
    },
  ];

  if (transfer.status === "rejected") {
    steps.push({
      key: "rejected",
      label: "Rejected",
      at: rejected?.timestamp,
      actor: actorLabel(rejected?.actor),
      detail: transfer.rejectionReason,
      tone: "negative",
    });
    return steps;
  }

  steps.push({
    key: "approved",
    label: "Approved",
    at: approved?.timestamp,
    actor: actorLabel(approved?.actor ?? transfer.approvedBy),
  });
  steps.push({
    key: "processing",
    label: "Processing",
    at: initiated?.timestamp,
    actor: actorLabel(initiated?.actor),
  });

  if (transfer.status === "failed") {
    steps.push({
      key: "failed",
      label: "Failed",
      at: failed?.timestamp,
      detail: transfer.failureReason,
      tone: "negative",
    });
    return steps;
  }

  steps.push({
    key: "expected",
    label: "Expected settlement",
    dateOnly: transfer.expectedSettlementDate,
    // The expectation is "complete" once the real settlement happened.
    at: settled?.timestamp,
    detail:
      transfer.expectedSettlementDate === undefined
        ? "Set at initiation from the 2:00 PM ET cutoff"
        : undefined,
  });
  steps.push({
    key: "settled",
    label: "Settled",
    at: settled?.timestamp,
    actor: actorLabel(settled?.actor),
    detail:
      transfer.bill !== undefined && settled !== undefined
        ? `Opened ${transfer.bill.term} T-bill ${transfer.bill.cusip}`
        : transfer.bill !== undefined
          ? `Will open ${transfer.bill.term} T-bill ${transfer.bill.cusip}`
          : undefined,
  });
  return steps;
}

function TimelineRow({ step, last }: { step: TimelineStep; last: boolean }) {
  const done = step.at !== undefined;
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0" data-testid={`step-${step.key}`}>
      {!last && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-4 left-[5px] h-[calc(100%-0.75rem)] w-px",
            done ? "bg-chart-1/50" : "border-l border-dashed border-border",
          )}
        />
      )}
      <span
        aria-hidden="true"
        className={cn(
          "mt-1 size-[11px] shrink-0 rounded-full",
          done
            ? step.tone === "negative"
              ? "bg-negative"
              : "bg-chart-1"
            : "border-2 border-border bg-transparent",
        )}
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn(
            "text-sm leading-4 font-medium",
            !done && "text-muted-foreground",
            step.tone === "negative" && "text-negative",
          )}
        >
          {step.label}
          {!done && step.dateOnly === undefined && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground/70">
              pending
            </span>
          )}
        </span>
        <span className="text-xs text-muted-foreground">
          {done && step.at !== undefined && step.key !== "expected" && formatInstant(step.at)}
          {step.key === "expected" &&
            step.dateOnly !== undefined &&
            formatDate(step.dateOnly)}
          {!done && step.dateOnly === undefined && "—"}
        </span>
        {step.actor !== undefined && done && (
          <span className="text-xs text-muted-foreground">{step.actor}</span>
        )}
        {step.detail !== undefined && (
          <span className="text-xs text-muted-foreground/80">{step.detail}</span>
        )}
      </div>
    </li>
  );
}

export function TransferDetailDialog({
  transfer,
  auditLog,
  onClose,
}: {
  transfer: Transfer | null;
  auditLog: readonly AuditEvent[];
  onClose: () => void;
}) {
  if (transfer === null) return null;
  const steps = timelineSteps(transfer, auditLog);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="transfer-detail">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-3 pr-8">
            <span className="truncate">{transfer.memo}</span>
            <Badge variant="outline" className="shrink-0 tabular-nums">
              {transfer.id}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            {ACCOUNTS[transfer.fromAccountId].displayName} →{" "}
            {ACCOUNTS[transfer.toAccountId].displayName} ·{" "}
            <MoneyText cents={transfer.amountCents} className="text-current" />
          </DialogDescription>
        </DialogHeader>
        <ol className="mt-1" data-testid="transfer-timeline">
          {steps.map((step, i) => (
            <TimelineRow key={step.key} step={step} last={i === steps.length - 1} />
          ))}
        </ol>
        <Link
          href={`/activity?ref=${encodeURIComponent(transfer.id)}`}
          className="text-xs text-chart-1 underline-offset-2 hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          data-testid="view-audit-trail"
        >
          View audit trail for {transfer.id} →
        </Link>
      </DialogContent>
    </Dialog>
  );
}
