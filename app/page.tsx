import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon, BookOpenIcon } from "lucide-react";
import { GITHUB_URL, SiteFooter } from "@/components/site-footer";
import { YourNumber } from "@/components/your-number";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { thirteenWeekBillYield } from "@/lib/analysis";
import { getRatesBundle } from "@/lib/rates";

/**
 * The landing page: everything a stranger needs in one screen — what this
 * is, that the rates are real, that the money is not, and two doors: the
 * demo itself and the write-up of how it's built. The yield-lost widget is
 * the hook; it runs the same math as the app on whatever balance the reader
 * types, at the same cached live rates.
 */

export const metadata: Metadata = {
  title: "Idle — your startup's idle cash, at live market rates",
  description:
    "A demo treasury dashboard: simulated ledger, live FRED and U.S. Treasury rates, and floating-point-free money math. See what idle checking cash forgoes in a year.",
  openGraph: {
    images: [{ url: "/api/og", width: 1200, height: 630 }],
  },
};

export default async function LandingPage() {
  const rates = await getRatesBundle();
  const bill = thirteenWeekBillYield(rates.auctions);

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-6 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
        <section className="flex flex-col gap-6">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold tracking-tight">idle</span>
            <span aria-hidden className="mt-1.5 size-1.5 rounded-full bg-chart-1" />
            <span className="ml-2 rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">
              Demo — simulated ledger, live market rates
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <h1 className="text-4xl font-semibold tracking-tight text-balance">
              Your startup&apos;s idle cash, at live market rates
            </h1>
            <p className="text-muted-foreground text-pretty">
              A treasury dashboard for a fictional startup: T-bill ladders,
              maker-checker transfers, and a double-entry ledger — priced from
              real FRED and U.S. Treasury data, with money math that never
              touches a float. Nothing real moves; the tour explains itself.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              data-testid="open-demo"
              className={buttonVariants({ size: "lg" })}
            >
              Open the demo <ArrowRightIcon data-icon="inline-end" />
            </Link>
            <a
              href={`${GITHUB_URL}#readme`}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <BookOpenIcon data-icon="inline-start" /> Read how it&apos;s built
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
