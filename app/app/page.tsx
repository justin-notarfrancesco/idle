import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, UsersIcon } from "lucide-react";
import { BankConnectionsCard } from "@/components/bank/bank-connections-card";
import { MoneyText } from "@/components/money-text";
import { OrgInvitesCard } from "@/components/org-invites";
import { CreateOrgForm } from "@/components/create-org-form";
import { StatCard } from "@/components/stat-card";
import { YieldLostCounter } from "@/components/yield-lost-counter";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  BANK_ASSUMPTION_NOTES,
  BANK_IDLE_LABEL,
  idleCashInsights,
  isIdleCashAccount,
} from "@/lib/bank";
import { isBankDataConfigured, plaidEnv } from "@/lib/bank/plaid";
import { getBankDataForOrg } from "@/lib/bank/server";
import { getOrgContext } from "@/lib/orgs/server";
import { can } from "@/lib/orgs/roles";
import { getCurrentRatesBundle } from "@/lib/rates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview · Idle" };

/**
 * A signed-in user's workspace home.
 *
 * Before any organization exists the page is the door in: create one, or
 * accept a pending invitation addressed to a verified email. With an org
 * active it runs on what's real: connected bank accounts (read-only, via
 * Plaid) feed the balances and the yield-lost counter — the same math the
 * demo runs, now on the org's actual cash. Nothing is seeded or fabricated;
 * before the first connection the numbers are honestly zero.
 */
export default async function WorkspaceOverviewPage() {
  const context = await getOrgContext();
  if (context === null) return null; // unreachable behind auth.protect()
  const firstName = context.user.name?.split(" ")[0] ?? null;

  const invitesCard = context.invites.length > 0 && (
    <OrgInvitesCard
      invites={context.invites.map((invite) => ({
        id: invite.id,
        orgName: invite.orgName,
        role: invite.role,
        email: invite.email,
      }))}
    />
  );

  if (context.active === null) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-8">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {firstName !== null ? `Welcome, ${firstName}` : "Welcome"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Idle workspaces belong to an organization. Create yours, or accept
            an invitation.
          </p>
        </header>
        {invitesCard}
        <Card data-testid="create-org-card">
          <CardHeader>
            <CardTitle>Create your organization</CardTitle>
            <CardDescription>
              A shared workspace with its own ledger, teammates and roles, and
              an append-only audit log. You&apos;ll be its owner.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateOrgForm />
          </CardContent>
        </Card>
      </div>
    );
  }

  const orgId = context.active.orgId;
  const [bank, rates] = await Promise.all([
    getBankDataForOrg(orgId),
    getCurrentRatesBundle(),
  ]);
  const insights = idleCashInsights(bank.items, bank.transactions, rates.auctions);
  const liveItems = bank.items.filter((item) => item.status !== "revoked");
  const connectedAccounts = liveItems.flatMap((item) => item.accounts);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {firstName !== null ? `Welcome, ${firstName}` : "Welcome"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {context.active.name} — here&apos;s where things stand.
        </p>
      </header>

      {invitesCard}

      <section
        aria-label="Balances"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <StatCard
          label="Idle cash"
          value={
            <span data-testid="workspace-cash">
              <MoneyText cents={insights.idleCashCents} />
            </span>
          }
          hint={
            connectedAccounts.length === 0
              ? "No accounts connected"
              : `across ${insights.idleAccountIds.length} connected account${
                  insights.idleAccountIds.length === 1 ? "" : "s"
                }`
          }
        />
        <StatCard
          label="Treasury"
          value={<MoneyText cents={0n} />}
          hint="No positions yet"
        />
        <StatCard
          label="Monthly burn"
          value={<MoneyText cents={insights.burnCents} />}
          hint={
            connectedAccounts.length === 0
              ? "Connect an account to measure it"
              : "gross outflows, trailing 90 days ÷ 3"
          }
        />
      </section>

      {insights.lost !== null && (
        <Card size="sm">
          <CardContent
            className="flex min-h-16 flex-col justify-center gap-1"
            data-testid="workspace-yield-lost"
          >
            <span className="text-sm font-medium text-muted-foreground">
              Yield lost to idle cash
            </span>
            <YieldLostCounter
              {...insights.lost}
              idleLabel={BANK_IDLE_LABEL}
              assumptionNotes={BANK_ASSUMPTION_NOTES}
            />
          </CardContent>
        </Card>
      )}

      <BankConnectionsCard
        orgId={orgId}
        canManage={can(context.active.role, "manage_bank_connections")}
        configured={isBankDataConfigured()}
        sandbox={plaidEnv() === "sandbox"}
        items={bank.items.map((item) => ({
          id: item.id,
          institutionName: item.institutionName,
          status: item.status,
          accounts: item.accounts.map((account) => ({
            id: account.id,
            name: account.name,
            mask: account.mask,
            subtype: account.subtype,
            currentCents: account.currentCents,
            balanceAsOf: account.balanceAsOf,
            idle: isIdleCashAccount(account.type, account.subtype),
          })),
        }))}
      />

      {connectedAccounts.length > 0 ? (
        <Card size="sm">
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Plan what this cash could earn on the Treasury page.
            </p>
            <Link
              href="/app/treasury"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              Plan a ladder
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>While you&apos;re setting up</CardTitle>
            <CardDescription>
              The interactive demo runs the full product — transfers, approvals,
              settling T-bill ladders — on a sample company at real market
              rates. Moving real money stays demo-only until a licensed partner
              ships.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link
              href="/dashboard"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              Explore the demo
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
            <Link
              href="/app/organization"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              <UsersIcon data-icon="inline-start" />
              Invite your team
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
