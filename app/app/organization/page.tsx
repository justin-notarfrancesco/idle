import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  InviteCard,
  MembersCard,
  PendingInvitesCard,
  RolesCard,
} from "@/components/org-members";
import { Badge } from "@/components/ui/badge";
import { getDb } from "@/lib/db";
import { ROLE_LABEL, can } from "@/lib/orgs";
import { getOrgContext } from "@/lib/orgs/server";
import { listMembers, listPendingInvites } from "@/lib/orgs/service";

export const metadata: Metadata = { title: "Organization · Idle" };

/**
 * The active organization's team page: members and their roles, invitations
 * by email, and the role explainer. What renders as editable follows the
 * caller's role, but the server actions re-check on every mutation — this
 * page is a view of the rules, not their enforcement.
 */
export default async function OrganizationPage() {
  const context = await getOrgContext();
  if (context === null || context.active === null) redirect("/app");
  const { active, user } = context;

  const db = getDb();
  const [members, pendingInvites] = await Promise.all([
    listMembers(db, active.orgId),
    listPendingInvites(db, active.orgId),
  ]);

  const manage = can(active.role, "manage_members");
  const invite = can(active.role, "invite_members");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
          {active.name}
          <Badge variant="secondary" data-testid="org-role-badge">
            {ROLE_LABEL[active.role]}
          </Badge>
        </h1>
        <p className="text-sm text-muted-foreground">
          Who can see this workspace, and what they&apos;re allowed to do.
          Every change here lands in the audit log.
        </p>
      </header>

      <MembersCard
        orgId={active.orgId}
        selfUserId={user.userId}
        canManage={manage}
        members={members}
      />

      {invite && <InviteCard orgId={active.orgId} />}

      {pendingInvites.length > 0 && (
        <PendingInvitesCard
          orgId={active.orgId}
          canRevoke={invite}
          invites={pendingInvites.map((i) => ({
            id: i.id,
            email: i.email,
            role: i.role,
            createdAt: i.createdAt,
          }))}
        />
      )}

      <RolesCard />
    </div>
  );
}
