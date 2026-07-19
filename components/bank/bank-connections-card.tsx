"use client";

/**
 * Connected bank accounts — the workspace's honest inventory of what Idle
 * can see (balances and transactions, read-only) and its controls: connect,
 * refresh, repair a broken login, disconnect. Every button here is UI
 * manners only; the server actions re-check role and membership on each
 * call.
 *
 * A "Sandbox" badge renders whenever the deployment talks to Plaid's
 * sandbox — the same labeling rule as the demo: simulated things say so.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LandmarkIcon, RefreshCwIcon } from "lucide-react";
import { ConnectBankButton } from "@/components/bank/connect-bank-button";
import { MoneyText } from "@/components/money-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  disconnectBankItemAction,
  refreshBankDataAction,
} from "@/lib/bank/actions";
import { cn } from "@/lib/utils";

export interface BankAccountView {
  readonly id: string;
  readonly name: string;
  readonly mask: string | null;
  readonly subtype: string | null;
  readonly currentCents: bigint | null;
  /** ISO instant of the last balance sync, or null before one. */
  readonly balanceAsOf: string | null;
  /** Whether this account feeds the idle-cash analytics. */
  readonly idle: boolean;
}

export interface BankItemView {
  readonly id: string;
  readonly institutionName: string;
  readonly status: "active" | "login_required" | "revoked";
  readonly accounts: readonly BankAccountView[];
}

// Pinned to ET like every other stamp in the app — without a timeZone the
// server renders UTC and the browser the visitor's zone, so the SSR'd text
// wouldn't match. Date and time joined by hand — ICU's date-time glue varies
// between server and browser (see the note in as-of.tsx).
function asOfLabel(iso: string): string {
  const instant = new Date(iso);
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
  }).format(instant);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
  return `${date}, ${time} ET`;
}

export function BankConnectionsCard({
  orgId,
  items,
  canManage,
  configured,
  sandbox,
}: {
  orgId: string;
  items: readonly BankItemView[];
  /** Whether the viewer may connect/disconnect (owner or admin). */
  canManage: boolean;
  /** Whether this deployment has Plaid keys at all. */
  configured: boolean;
  /** True when talking to Plaid's sandbox — labels the card. */
  sandbox: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();

  function refresh() {
    setError(null);
    startRefresh(async () => {
      const result = await refreshBankDataAction(orgId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  const connectable = items.filter((item) => item.status !== "revoked");

  return (
    <Card data-testid="bank-connections">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Connected accounts
          {sandbox && configured && (
            <Badge variant="outline" data-testid="bank-sandbox-badge">
              Sandbox
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          Read-only — Idle sees balances and transactions and can never move
          money. Access tokens are encrypted at rest, and revoking access at
          your bank cuts Idle off immediately.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {connectable.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No bank accounts connected yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {connectable.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-lg border p-3"
                data-testid={`bank-item-${item.id}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <LandmarkIcon aria-hidden className="size-4 text-muted-foreground" />
                    {item.institutionName}
                    {item.status === "login_required" && (
                      <Badge variant="destructive">Reconnect needed</Badge>
                    )}
                  </span>
                  <span className="flex items-center gap-1.5">
                    {item.status === "login_required" && canManage && (
                      <ConnectBankButton orgId={orgId} itemId={item.id} variant="outline">
                        Reconnect
                      </ConnectBankButton>
                    )}
                    {canManage && (
                      <DisconnectButton
                        orgId={orgId}
                        itemId={item.id}
                        institutionName={item.institutionName}
                        onError={setError}
                      />
                    )}
                  </span>
                </div>
                <ul className="flex flex-col gap-1">
                  {item.accounts.map((account) => (
                    <li
                      key={account.id}
                      className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
                    >
                      <span className={cn(!account.idle && "text-muted-foreground")}>
                        {account.name}
                        {account.mask !== null && (
                          <span className="text-muted-foreground"> ••{account.mask}</span>
                        )}
                        {!account.idle && (
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            · not counted as idle cash
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums">
                        {account.currentCents === null ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <MoneyText cents={account.currentCents} />
                        )}
                        {account.balanceAsOf !== null && (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            as of {asOfLabel(account.balanceAsOf)}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {configured && canManage && (
            <ConnectBankButton orgId={orgId}>
              {connectable.length === 0
                ? "Connect a bank account"
                : "Connect another account"}
            </ConnectBankButton>
          )}
          {configured && connectable.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              disabled={refreshing}
              data-testid="refresh-bank-data"
            >
              <RefreshCwIcon
                data-icon="inline-start"
                className={cn(refreshing && "animate-spin")}
              />
              Refresh balances
            </Button>
          )}
          {!configured && (
            <p className="text-[13px] text-muted-foreground">
              Bank connections aren&apos;t configured in this environment.
              Set the <code>PLAID_*</code> keys to enable them.
            </p>
          )}
          {configured && !canManage && connectable.length === 0 && (
            <p className="text-[13px] text-muted-foreground">
              An owner or admin can connect the first account.
            </p>
          )}
        </div>
        {error !== null && <p className="text-[13px] text-negative">{error}</p>}
      </CardContent>
    </Card>
  );
}

/** Two-step disconnect: the first click arms it, the second commits. */
function DisconnectButton({
  orgId,
  itemId,
  institutionName,
  onError,
}: {
  orgId: string;
  itemId: string;
  institutionName: string;
  onError: (message: string) => void;
}) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [pending, startTransition] = useTransition();

  function disconnect() {
    if (!armed) {
      setArmed(true);
      return;
    }
    startTransition(async () => {
      const result = await disconnectBankItemAction(orgId, itemId);
      if (!result.ok) {
        onError(result.error);
        setArmed(false);
        return;
      }
      router.refresh();
    });
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={disconnect}
      onBlur={() => setArmed(false)}
      disabled={pending}
      aria-label={
        armed
          ? `Confirm disconnecting ${institutionName}`
          : `Disconnect ${institutionName}`
      }
      data-testid={`disconnect-${itemId}`}
      className={cn(armed && "border-negative text-negative")}
    >
      {armed ? "Confirm disconnect" : "Disconnect"}
    </Button>
  );
}
