"use client";

/**
 * Organization page client components: the member list (role changes,
 * removal) and the pending-invitation list with revoke. Buttons
 * here are a courtesy — every mutation re-checks the caller's role server-side, and the audit log records each one.
 */

import { XIcon } from "lucide-react";
import { useState, useTransition } from "react";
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
  removeMemberAction,
  revokeInviteAction,
  updateMemberRoleAction,
  type ActionResult,
} from "@/lib/orgs/actions";
import {
  ORG_ROLES,
  ROLE_DESCRIPTION,
  ROLE_LABEL,
  type OrgRole,
} from "@/lib/orgs";

const SELECT_CLASS =
  "h-8 rounded-md border bg-transparent px-2 text-sm shadow-xs outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50";

export interface MemberView {
  readonly userId: string;
  readonly role: OrgRole;
  readonly email: string | null;
  readonly name: string | null;
  readonly joinedAt: string;
}

export interface OrgInviteView {
  readonly id: string;
  readonly email: string;
  readonly role: OrgRole;
  readonly createdAt: string;
}

function memberTitle(member: MemberView): string {
  return member.name ?? member.email ?? member.userId;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function MembersCard({
  orgId,
  members,
  selfUserId,
  canManage,
}: {
  orgId: string;
  members: readonly MemberView[];
  selfUserId: string;
  canManage: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>): void {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <Card data-testid="org-members">
      <CardHeader>
        <CardTitle>Members</CardTitle>
        <CardDescription>
          {members.length === 1 ? "1 person" : `${members.length} people`} in
          this organization.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {members.map((member) => (
          <div
            key={member.userId}
            data-testid="org-member-row"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-medium">
                {memberTitle(member)}
                {member.userId === selfUserId && (
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                    (you)
                  </span>
                )}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {member.email ?? "email unknown"} · joined {formatDate(member.joinedAt)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {canManage ? (
                <select
                  aria-label={`Role for ${memberTitle(member)}`}
                  className={SELECT_CLASS}
                  value={member.role}
                  disabled={pending}
                  onChange={(event) =>
                    run(() =>
                      updateMemberRoleAction(orgId, member.userId, event.target.value),
                    )
                  }
                >
                  {ORG_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABEL[role]}
                    </option>
                  ))}
                </select>
              ) : (
                <Badge variant="secondary">{ROLE_LABEL[member.role]}</Badge>
              )}
              {canManage && member.userId !== selfUserId && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={pending}
                  aria-label={`Remove ${memberTitle(member)}`}
                  onClick={() => run(() => removeMemberAction(orgId, member.userId))}
                >
                  <XIcon />
                </Button>
              )}
            </div>
          </div>
        ))}
        {error !== null && (
          <p role="alert" className="text-[13px] text-negative">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function PendingInvitesCard({
  orgId,
  invites,
  canRevoke,
}: {
  orgId: string;
  invites: readonly OrgInviteView[];
  canRevoke: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Card data-testid="org-pending-invites">
      <CardHeader>
        <CardTitle>Pending invitations</CardTitle>
        <CardDescription>
          Sent but not yet accepted. Revoking closes the offer.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {invites.map((invite) => (
          <div
            key={invite.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-medium">{invite.email}</span>
              <span className="text-xs text-muted-foreground">
                as {ROLE_LABEL[invite.role].toLowerCase()} · invited{" "}
                {formatDate(invite.createdAt)}
              </span>
            </div>
            {canRevoke && (
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                data-testid="invite-revoke"
                onClick={() => {
                  setError(null);
                  startTransition(async () => {
                    const result = await revokeInviteAction(orgId, invite.id);
                    if (!result.ok) setError(result.message);
                  });
                }}
              >
                Revoke
              </Button>
            )}
          </div>
        ))}
        {error !== null && (
          <p role="alert" className="text-[13px] text-negative">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** The role explainer — what each role may do, viewers' read-only rule included. */
export function RolesCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Roles</CardTitle>
        <CardDescription>
          Enforced server-side on every action, not just in the UI.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {ORG_ROLES.map((role) => (
          <div key={role} className="flex items-baseline gap-2 text-sm">
            <Badge variant="secondary">{ROLE_LABEL[role]}</Badge>
            <span className="text-muted-foreground">{ROLE_DESCRIPTION[role]}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
