"use client";

/**
 * Bare debug view of the ledger store — no real UI yet, just enough to see
 * and poke the simulation: derived balances, T-bill positions marked to
 * model, transfers with their legal actions, the audit log tail, and a raw
 * state dump. Replaced by the real dashboard later.
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useSeedRates } from "@/components/rates-provider";
import {
  ACCOUNTS,
  INTERNAL_ACCOUNT_IDS,
  legalActions,
  selectBalances,
  selectTreasuryValue,
  tbillValueOn,
  useLedgerStore,
  type TransferResult,
} from "@/lib/ledger";
import { formatCents } from "@/lib/money";

function dumpJson(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, v: unknown) => (typeof v === "bigint" ? `${v.toString()}n` : v),
    2,
  );
}

export function LedgerDebug() {
  const rates = useSeedRates();
  const state = useLedgerStore();
  const [lastError, setLastError] = useState<string | null>(null);

  // Hydrate from localStorage (skipHydration keeps the server away from it),
  // then seed on first visit.
  useEffect(() => {
    void (async () => {
      await useLedgerStore.persist.rehydrate();
      if (useLedgerStore.getState().seededAt === null) {
        useLedgerStore.getState().resetDemo(rates);
      }
    })();
  }, [rates]);

  if (state.seededAt === null) {
    return <main className="p-8 font-mono text-sm">Seeding demo ledger…</main>;
  }

  const balances = selectBalances(state);
  const asOf = new Date().toISOString().slice(0, 10);
  const treasury = selectTreasuryValue(state, asOf);
  const report = (result: TransferResult): void =>
    setLastError(result.ok ? null : dumpJson(result.error));

  return (
    <main className="flex flex-col gap-8 p-8 font-mono text-sm">
      <header className="flex items-center gap-4">
        <h1 className="text-lg font-semibold">/debug — Meridian Robotics ledger</h1>
        <Button
          size="sm"
          variant="destructive"
          data-testid="reset-demo"
          onClick={() => useLedgerStore.getState().resetDemo(rates)}
        >
          Reset demo
        </Button>
        <span className="text-muted-foreground">
          seeded {state.seededAt} · seed {state.seedNumber} · {state.entries.length}{" "}
          entries
        </span>
      </header>

      <section>
        <h2 className="mb-2 font-semibold">Balances (derived from the journal)</h2>
        <table data-testid="ledger-balances">
          <tbody>
            {INTERNAL_ACCOUNT_IDS.map((id) => (
              <tr key={id}>
                <td className="pr-6">{ACCOUNTS[id].displayName}</td>
                <td className="text-right tabular-nums" data-testid={`balance-${id}`}>
                  {formatCents(balances[id])}
                </td>
              </tr>
            ))}
            <tr className="text-muted-foreground">
              <td className="pr-6">Treasury marked to model ({asOf})</td>
              <td className="text-right tabular-nums">
                {formatCents(treasury.valueCents)} (+{formatCents(treasury.accruedCents)}{" "}
                accrued)
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">T-bill positions</h2>
        <ul className="flex flex-col gap-1" data-testid="tbill-positions">
          {state.positions.map((p) => (
            <li key={p.id}>
              [{p.status}] {p.term} {p.cusip} · face {formatCents(p.faceValueCents)} ·
              bought {p.purchaseDate} at {formatCents(p.purchasePriceCents)} (
              {p.discountRate}% discount, {p.investmentRate}% BEY) · matures{" "}
              {p.maturityDate}
              {p.status === "open" && ` · value ${formatCents(tbillValueOn(p, asOf))}`}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Transfers</h2>
        <Button
          size="sm"
          variant="outline"
          data-testid="new-sweep"
          onClick={() =>
            report(
              useLedgerStore.getState().createTransfer({
                fromAccountId: "operating",
                toAccountId: "mmf",
                amountCents: 250_000_00n,
                memo: "Manual $250k sweep from /debug",
              }),
            )
          }
        >
          New $250k sweep (operating → money market)
        </Button>
        {lastError !== null && (
          <pre className="mt-2 text-red-600" data-testid="transfer-error">
            {lastError}
          </pre>
        )}
        <ul className="mt-2 flex flex-col gap-2" data-testid="transfers">
          {Object.values(state.transfers).map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <span>
                {t.id} [{t.status}] {ACCOUNTS[t.fromAccountId].displayName} →{" "}
                {ACCOUNTS[t.toAccountId].displayName} {formatCents(t.amountCents)}
                {t.initiatedAt && ` · initiated ${t.initiatedAt}`}
                {t.expectedSettlementDate && ` · expected ${t.expectedSettlementDate}`}
                {t.settledAt && ` · settled ${t.settledAt}`}
                {t.rejectionReason && ` · rejected: ${t.rejectionReason}`}
                {t.failureReason && ` · failed: ${t.failureReason}`}
              </span>
              {legalActions(t.status).map((action) => (
                <Button
                  key={action}
                  size="sm"
                  variant="outline"
                  data-testid={`${t.id}-${action}`}
                  onClick={() =>
                    report(useLedgerStore.getState().advanceTransfer(t.id, action))
                  }
                >
                  {action}
                </Button>
              ))}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">
          Audit log (last 20 of {state.auditLog.length})
        </h2>
        <ol className="flex flex-col gap-1" data-testid="audit-log">
          {state.auditLog.slice(-20).map((event) => (
            <li key={event.seq}>
              #{event.seq} {event.timestamp} [{event.kind}] {event.actor}:{" "}
              {event.description}
            </li>
          ))}
        </ol>
      </section>

      <details>
        <summary className="cursor-pointer font-semibold">Raw store state</summary>
        <pre className="mt-2 overflow-x-auto text-xs">
          {dumpJson({
            seededAt: state.seededAt,
            seedNumber: state.seedNumber,
            transfers: state.transfers,
            positions: state.positions,
            entries: state.entries,
          })}
        </pre>
      </details>
    </main>
  );
}
