import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon, BookOpenIcon } from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LogoMark } from "@/components/logo";
import { GITHUB_URL, SiteFooter, WAITLIST_URL } from "@/components/site-footer";
import { TrackedLink } from "@/components/track-link";
import { YourNumber } from "@/components/your-number";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { thirteenWeekBillYield } from "@/lib/analysis";
import { getRatesBundle } from "@/lib/rates";
import { cn } from "@/lib/utils";

/**
 * The landing page: everything a stranger needs in one screen — the problem
 * (idle cash forgoes yield), that the rates are real, that the demo is a
 * demo, and two doors: try it now or join the waitlist. The yield-lost
 * widget is the hook; it runs the same math as the app on whatever balance
 * the reader types, at the same cached live rates.
 */

export const metadata: Metadata = {
  title: "Idle — your startup's idle cash, at live market rates",
  description:
    "Idle is treasury automation for startups. See what your idle checking cash forgoes in a year at live FRED and U.S. Treasury rates, then try the interactive demo.",
  openGraph: {
    images: [{ url: "/api/og", width: 1200, height: 630 }],
  },
};

export default async function LandingPage() {
  const rates = await getRatesBundle();
  const bill = thirteenWeekBillYield(rates.auctions);

  return (
    <div className="flex min-h-dvh flex-col">
      <header
        data-testid="landing-auth-nav"
        className="mx-auto flex w-full max-w-6xl items-center justify-end gap-4 px-6 pt-5"
      >
        <Link
          href="/pricing"
          data-testid="landing-pricing"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Pricing
        </Link>
        <AuthNav />
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-6 pt-6 pb-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
        <section className="flex flex-col gap-6">
          <div className="flex items-center gap-2">
            <LogoMark className="h-5" />
            <span className="text-[15px] font-semibold tracking-tight">idle</span>
            <span className="ml-2 rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">
              Demo — simulated ledger, live market rates
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <h1 className="text-4xl font-semibold tracking-tight text-balance">
              Your startup&apos;s idle cash, at live market rates
            </h1>
            <p className="text-muted-foreground text-pretty">
              Idle cash is a silent expense: checking earns next to nothing
              while T-bills pay real yield. <b>Idle is treasury automation for
              startups</b> — T-bill ladders, maker-checker transfer controls, and
              a to-the-cent ledger, priced from live U.S. Treasury rates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <TrackedLink
              href="/dashboard"
              event="demo_opened"
              data-testid="open-demo"
              className={buttonVariants({ size: "lg" })}
            >
              Try the live demo <ArrowRightIcon data-icon="inline-end" />
            </TrackedLink>
            <TrackedLink
              href={WAITLIST_URL}
              event="waitlist_cta_clicked"
              eventLocation="landing"
              data-testid="join-waitlist"
              // Raw buttonVariants skips the Button component's cn(); without
              // tailwind-merge the base border-transparent beats the outline
              // variant's border-border.
              className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
            >
              Join the waitlist
            </TrackedLink>
            <a
              href={`${GITHUB_URL}#readme`}
              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              <BookOpenIcon className="size-4" /> Read how it&apos;s built
            </a>
          </div>

          <Card size="sm">
            <CardContent>
              <YourNumber bill={bill} />
            </CardContent>
          </Card>
        </section>

        <section aria-label="Dashboard preview" className="max-lg:hidden">
          <div className="overflow-hidden rounded-xl border shadow-lg">
            <Image
              src="/screenshot-dashboard-light.png"
              alt="The Idle dashboard: total cash position, per-account balances, cash over time, and the live yield-lost counter"
              width={1280}
              height={832}
              priority
              className="dark:hidden"
            />
            <Image
              src="/screenshot-dashboard-dark.png"
              alt="The Idle dashboard: total cash position, per-account balances, cash over time, and the live yield-lost counter"
              width={1280}
              height={832}
              priority
              className="hidden dark:block"
            />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
