"use client";

/**
 * The organization's plan. Plans can't be bought — Idle is fictional
 * (ADR-15) — so the one Stripe door left is the customer portal, for an
 * organization that already has a test subscription. Rendering follows the
 * caller's role and the plan the server resolved, but the server action
 * re-checks both on every submit — like the rest of the org UI, this card
 * is a view of the rules, not their enforcement.
 */

import Link from "next/link";
import { ArrowRightIcon, CreditCardIcon } from "lucide-react";
import { useActionState } from "react";
import {
  openBillingPortalAction,
  type BillingFormState,
} from "@/lib/billing/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const IDLE: BillingFormState = { status: "idle" };

export function BillingCard({
  orgId,
  planName,
  planId,
  statusLine,
  canManage,
  billingConfigured,
}: {
  orgId: string;
  planName: string;
  planId: "starter" | "growth" | "scale";
  /** One server-composed sentence: seats in use, renewal date, and so on. */
  statusLine: string;
  canManage: boolean;
  billingConfigured: boolean;
}) {
  const [portalState, portalAction, portalPending] = useActionState(
    openBillingPortalAction,
    IDLE,
  );
  const error =
    portalState.status === "error" ? portalState.message : null;

  return (
    <Card data-testid="billing-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          Plan
          <Badge variant="secondary" data-testid="billing-plan-badge">
            {planName}
          </Badge>
        </CardTitle>
        <CardDescription>{statusLine}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {canManage && planId !== "starter" && (
            <form action={portalAction}>
              <input type="hidden" name="orgId" value={orgId} />
              <Button
                type="submit"
                size="sm"
                variant="outline"
                disabled={portalPending}
                data-testid="billing-portal"
              >
                <CreditCardIcon data-icon="inline-start" />
                {portalPending ? "Opening Stripe…" : "Manage billing"}
              </Button>
            </form>
          )}
          <Link
            href="/pricing"
            className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Compare plans
            <ArrowRightIcon
              data-icon="inline-end"
              className="inline size-3.5 align-[-2px]"
            />
          </Link>
        </div>

        {!canManage && (
          <p className="text-xs text-muted-foreground">
            Only owners can manage billing.
          </p>
        )}
        {planId === "starter" && (
          <p className="text-xs text-muted-foreground" data-testid="billing-closed">
            Idle is a fictional company, so plans can&apos;t be bought.
          </p>
        )}
        {canManage && planId !== "starter" && !billingConfigured && (
          <p className="text-xs text-muted-foreground">
            Billing isn&apos;t configured in this environment, so the billing portal
            is unavailable here.
          </p>
        )}
        {error !== null && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
