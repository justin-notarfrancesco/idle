"use client";

/**
 * The workspace's company switcher: the same menu the demo renders, wired to
 * the user's real organizations. Selecting one sets the active-org cookie
 * (server action) and the whole workspace re-renders around it; the footer
 * action opens a dialog to create another organization.
 */

import { PlusIcon } from "lucide-react";
import { useState, useTransition } from "react";
import {
  CompanySwitcherMenu,
  type CompanyOption,
} from "@/components/company-switcher";
import { CreateOrgForm } from "@/components/create-org-form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { switchOrgAction } from "@/lib/orgs/actions";

export function OrgSwitcher({
  orgs,
  activeOrgId,
}: {
  orgs: readonly CompanyOption[];
  activeOrgId: string;
}) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  return (
    <div className="relative">
      <CompanySwitcherMenu
        companies={orgs}
        activeId={activeOrgId}
        onSelect={(orgId) => {
          if (orgId === activeOrgId) return;
          startTransition(async () => {
            const result = await switchOrgAction(orgId);
            setError(result.ok ? null : result.message);
          });
        }}
        footer={
          <DropdownMenuItem
            data-testid="org-switcher-create"
            onClick={() => setCreating(true)}
          >
            <PlusIcon className="size-4" />
            Create organization
          </DropdownMenuItem>
        }
      />
      {error !== null && (
        <p
          role="alert"
          data-testid="org-switch-error"
          onClick={() => setError(null)}
          className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-md border bg-popover px-3 py-2 text-[13px] text-negative shadow-md"
        >
          {error}
        </p>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Create an organization</DialogTitle>
            <DialogDescription>
              A new shared workspace with its own ledger, members, and audit
              log. You&apos;ll be its owner.
            </DialogDescription>
          </DialogHeader>
          <CreateOrgForm onCreated={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
