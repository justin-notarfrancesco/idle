import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ListIcon } from "lucide-react";
import { WorkspaceEmpty } from "@/components/workspace-empty";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Activity · Idle" };

export default function WorkspaceActivityPage() {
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
        title="No activity yet"
        description="Every posting, transfer state change, and maturity in your workspace will show up here as an append-only, exportable log. You're on the early-access list."
        action={
          <Link
            href="/activity"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            See it in the demo
            <ArrowRightIcon data-icon="inline-end" />
          </Link>
        }
      />
    </div>
  );
}
