"use client";

/**
 * The join flow: pending invitations addressed to the signed-in user's
 * verified emails, with accept/decline. Accepting adds the membership at the
 * invited role, switches the workspace to that org, and writes the org audit
 * event — all in the server action.
 */

import { MailIcon } from "lucide-react";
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
  acceptInviteAction,
  declineInviteAction,
  type ActionResult,
} from "@/lib/orgs/actions";
import { ROLE_LABEL, type OrgRole } from "@/lib/orgs";

export interface PendingInviteView {
  readonly id: string;
  readonly orgName: string;
  readonly role: OrgRole;
  readonly email: string;
}

export function OrgInvitesCard({ invites }: { invites: readonly PendingInviteView[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function respond(action: (id: string) => Promise<ActionResult>, id: string) {
    setError(null);
    startTransition(async () => {
      const result = await action(id);
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <Card data-testid="org-invites">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MailIcon className="size-4 text-chart-1" />
          You&apos;ve been invited
        </CardTitle>
        <CardDescription>
          Accepting joins the organization at the invited role and opens its
          workspace.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {invites.map((invite) => (
          <div
            key={invite.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-medium">{invite.orgName}</span>
              <span className="text-xs text-muted-foreground">
                as <Badge variant="secondary">{ROLE_LABEL[invite.role]}</Badge> ·
                sent to {invite.email}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                disabled={pending}
                data-testid="invite-accept"
                onClick={() => respond(acceptInviteAction, invite.id)}
              >
                Accept
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => respond(declineInviteAction, invite.id)}
              >
                Decline
              </Button>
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
