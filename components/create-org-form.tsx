"use client";

/**
 * The create-organization form — used inline on the workspace overview when
 * the user has no org yet, and inside the org switcher's dialog to add
 * another. The server action provisions the org (chart of accounts, owner
 * membership, audit event zero) and makes it the active one.
 */

import { useActionState, useEffect } from "react";
import { createOrgAction, type CreateOrgFormState } from "@/lib/orgs/actions";
import { Button } from "@/components/ui/button";

const IDLE: CreateOrgFormState = { status: "idle" };

export function CreateOrgForm({ onCreated }: { onCreated?: () => void }) {
  const [state, formAction, pending] = useActionState(createOrgAction, IDLE);

  useEffect(() => {
    if (state.status === "created") onCreated?.();
  }, [state, onCreated]);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] text-muted-foreground">
          Organization name
        </span>
        <input
          name="name"
          required
          minLength={2}
          maxLength={64}
          placeholder="Acme Inc."
          data-testid="create-org-name"
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </label>
      {state.status === "error" && (
        <p role="alert" className="text-[13px] text-negative">
          {state.message}
        </p>
      )}
      <Button type="submit" size="sm" disabled={pending} data-testid="create-org-submit">
        {pending ? "Creating…" : "Create organization"}
      </Button>
    </form>
  );
}
