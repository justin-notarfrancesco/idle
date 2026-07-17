import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ListIcon } from "lucide-react";
import { WorkspaceActivity } from "@/components/workspace-activity";
import { WorkspaceEmpty } from "@/components/workspace-empty";
import { buttonVariants } from "@/components/ui/button";
import { retentionCutoff } from "@/lib/billing/plans";
import { getEntitlementsForOrg } from "@/lib/billing/server";
import { getGuardedLedger, getOrgContext } from "@/lib/orgs/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Activity · Idle" };

/**
 * The workspace's audit trail — the real, append-only log from Postgres.
 * It is never empty once an org exists: creating the organization is event
 * zero, and every invitation, role change, and (eventually) money movement
 * appends to it. Exportable to CSV, like the demo's activity export.
 */
export default async function WorkspaceActivityPage() {
  const context = await getOrgContext();
  const active = context?.active ?? null;

  if (context === null || active === null) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="text-sm text-muted-foreground">
            An append-only log of everything that happens in your workspace.
          </p>
        </header>
        <WorkspaceEmpty
          icon={ListIcon}
          title="No organization yet"
          description="The audit log belongs to an organization — who did what, when, and from where, immutable and exportable. Create your organization to start the record."
          action={
            <Link
              href="/app"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              Create your organization
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          }
        />
      </div>
    );
  }

  // Both plan gates are applied here, on the server: the retention window
  // trims what leaves the database, and the export entitlement decides
  // whether the CSV endpoint is offered (that endpoint re-checks on its own).
  const [snapshot, entitlements] = await Promise.all([
    getGuardedLedger(active, context.user).getSnapshot(),
    getEntitlementsForOrg(active.orgId),
  ]);
  const cutoff = retentionCutoff(entitlements.auditRetentionDays);
  const events =
    cutoff === null
      ? snapshot.auditLog
      : snapshot.auditLog.filter((event) => new Date(event.timestamp) >= cutoff);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-6 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
        <p className="text-sm text-muted-foreground">
          The append-only audit log for {active.name}: who did what, when,
          and from where.
        </p>
      </header>
      <WorkspaceActivity
        events={events}
        orgName={active.name}
        exportHref={
          entitlements.auditExport
            ? `/api/orgs/${active.orgId}/audit/export`
            : null
        }
        retentionDays={entitlements.auditRetentionDays}
      />
    </div>
  );
}
