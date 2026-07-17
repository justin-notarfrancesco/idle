"use client";

/**
 * The organization's plan and its Stripe doors: upgrade (Checkout) and
 * manage (customer portal). Rendering follows the caller's role and the
 * plan the server resolved, but the server actions re-check both on every
 * submit — like the rest of the org UI, this card is a view of the rules,
 * not their enforcement.
 */

import Link from "next/link";
import { ArrowRightIcon, CreditCardIcon } from "lucide-react";
import { useActionState } from "react";
import {
  openBillingPortalAction,
  startGrowthCheckoutAction,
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
  checkoutNotice,
  canManage,
  billingConfigured,
}: {
  orgId: string;
  planName: string;
  planId: "starter" | "growth" | "scale";
  /** One server-composed sentence: seats in use, renewal date, and so on. */
  statusLine: string;
  /** Result of a just-finished Checkout visit, from the return URL. */
  checkoutNotice: "success" | "canceled" | null;
  canManage: boolean;
  billingConfigured: boolean;
}) {
  const [checkoutState, checkoutAction, checkoutPending] = useActionState(
    startGrowthCheckoutAction,
    IDLE,
  );
  const [portalState, portalAction, portalPending] = useActionState(
    openBillingPortalAction,
    IDLE,
  );
  const error =
    checkoutState.status === "error"
      ? checkoutState.message
      : portalState.status === "error"
        ? portalState.message
        : null;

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
        {checkoutNotice === "success" && (
          <p className="text-sm" role="status" data-testid="billing-success">
            Payment received. The upgrade lands as soon as Stripe confirms it —
            usually within seconds. Refresh if you don&apos;t see it yet.
          </p>
        )}
        {checkoutNotice === "canceled" && (
          <p className="text-sm text-muted-foreground" role="status">
            Checkout canceled — nothing was charged.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {canManage && planId === "starter" && (
            <form action={checkoutAction}>
              <input type="hidden" name="orgId" value={orgId} />
              <Button
                type="submit"
                size="sm"
                disabled={checkoutPending}
                data-testid="billing-upgrade"
              >
                <CreditCardIcon data-icon="inline-start" />
                {checkoutPending ? "Opening Stripe…" : "Upgrade to Growth"}
              </Button>
            </form>
          )}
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
            Only owners can change the plan.
          </p>
        )}
        {canManage && !billingConfigured && (
          <p className="text-xs text-muted-foreground">
            Billing isn&apos;t configured in this environment, so plan changes
            are unavailable here.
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
