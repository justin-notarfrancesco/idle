import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { currentUser } from "@clerk/nextjs/server";
import { MoneyText } from "@/components/money-text";
import { StatCard } from "@/components/stat-card";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview · Idle" };

/**
 * A signed-in user's workspace home. It starts empty by design: no seeded
 * ledger, no fabricated balances — the numbers below are honestly zero until
 * real account connection ships. The onboarding card says exactly that and
 * points back to the demo in the meantime.
 */
export default async function WorkspaceOverviewPage() {
  const user = await currentUser();
  const firstName = user?.firstName ?? null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {firstName !== null ? `Welcome, ${firstName}` : "Welcome"}
        </h1>
        <p className="text-sm text-muted-foreground">
          This is your Idle workspace. It&apos;s empty for now — here&apos;s
          what comes next.
        </p>
      </header>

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
        <CardContent>
          <Link
            href="/dashboard"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Explore the demo
            <ArrowRightIcon data-icon="inline-end" />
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
