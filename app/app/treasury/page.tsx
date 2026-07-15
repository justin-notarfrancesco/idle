import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, LandmarkIcon } from "lucide-react";
import { WorkspaceEmpty } from "@/components/workspace-empty";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Treasury · Idle" };

export default function WorkspaceTreasuryPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Treasury</h1>
        <p className="text-sm text-muted-foreground">
          T-bill ladders and positions from your connected accounts.
        </p>
      </header>
      <WorkspaceEmpty
        icon={LandmarkIcon}
        title="No positions yet"
        description="Once account connection ships, your T-bill ladder and Treasury positions will live here, priced from live U.S. Treasury rates. You're on the early-access list."
        action={
          <Link
            href="/treasury"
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
