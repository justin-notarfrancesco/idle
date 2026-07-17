import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, UsersIcon } from "lucide-react";
import { MoneyText } from "@/components/money-text";
import { OrgInvitesCard } from "@/components/org-invites";
import { CreateOrgForm } from "@/components/create-org-form";
import { StatCard } from "@/components/stat-card";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getOrgContext } from "@/lib/orgs/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview · Idle" };

/**
 * A signed-in user's workspace home.
 *
 * Before any organization exists the page is the door in: create one, or
 * accept a pending invitation addressed to a verified email. With an org
 * active it stays honestly empty — no seeded ledger, no fabricated balances;
 * the numbers below are genuinely zero until real account connection ships —
 * and points at the team page and the demo in the meantime.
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

      <Card>
        <CardHeader>
          <CardTitle>Connect your first account</CardTitle>
          <CardDescription>
            Linking real bank accounts and funding a T-bill ladder is coming
            soon — you&apos;re on the early-access list, and we&apos;ll email
            you the moment it&apos;s ready. Until then, the interactive demo
            runs the full product on a sample company at live market rates.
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

      <section
        aria-label="Balances"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <StatCard
          label="Cash"
          value={<MoneyText cents={0n} />}
          hint="No accounts connected"
        />
        <StatCard
          label="Treasury"
          value={<MoneyText cents={0n} />}
          hint="No positions yet"
        />
        <StatCard
          label="Yield captured"
          value={<MoneyText cents={0n} />}
          hint="Nothing invested yet"
        />
      </section>
    </div>
  );
}
