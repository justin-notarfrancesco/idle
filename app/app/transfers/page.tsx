import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRightIcon, ArrowRightIcon } from "lucide-react";
import { WorkspaceEmpty } from "@/components/workspace-empty";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Transfers · Idle" };

export default function WorkspaceTransfersPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Transfers</h1>
        <p className="text-sm text-muted-foreground">
          Maker-checker transfers between your connected accounts.
        </p>
      </header>
      <WorkspaceEmpty
        icon={ArrowLeftRightIcon}
        title="No transfers yet"
        description="When funding is live, transfers you initiate — with maker-checker approval and settlement tracking — will appear here. You're on the early-access list."
        action={
          <Link
            href="/transfers"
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
