import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRightIcon,
  BookOpenIcon,
  LayersIcon,
  ReceiptIcon,
  SignalIcon,
  UserCheckIcon,
} from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LiveForgoneCounter } from "@/components/landing/live-forgone-counter";
import { RatesTicker, type RateTick } from "@/components/landing/rates-ticker";
import { Reveal } from "@/components/landing/reveal";
import { LogoMark } from "@/components/logo";
import { DOCS_URL, SiteFooter, WAITLIST_URL } from "@/components/site-footer";
import { TrackedLink } from "@/components/track-link";
import { YourNumber } from "@/components/your-number";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { thirteenWeekBillYield } from "@/lib/analysis";
import { getRatesBundle } from "@/lib/rates";
import { cn } from "@/lib/utils";

/**
 * The landing page: everything a stranger needs, now with the story told in
 * motion. Above the fold it still does the whole job — the problem (idle cash
 * forgoes yield), that the rates are real, that the demo is a demo, and two
 * doors: try it now or join the waitlist. The dynamism earns its keep by being
 * on-message: a to-the-cent counter tickers the forgone yield in real time, a
 * marquee proves the rates are live, and the how-it-works and capability
 * sections reveal as you scroll. Every moving part is gated on
 * `prefers-reduced-motion` and collapses to a static, legible page.
 */

export const metadata: Metadata = {
  title: "Idle — your startup's idle cash, at live market rates",
  description:
    "Idle is treasury automation for startups. See what your idle checking cash forgoes in a year at live FRED and U.S. Treasury rates, then try the interactive demo.",
  openGraph: {
    images: [{ url: "/api/og", width: 1200, height: 630 }],
  },
};

const CAPABILITIES = [
  {
    icon: LayersIcon,
    title: "T-bill ladders",
    body: "Roll a laddered book of Treasury bills sized to your runway, so cash stays liquid as each rung matures.",
  },
  {
    icon: UserCheckIcon,
    title: "Maker-checker controls",
    body: "Every transfer is proposed by one person and approved by another — segregation of duties, enforced.",
  },
  {
    icon: ReceiptIcon,
    title: "To-the-cent ledger",
    body: "An append-only, audited ledger in exact integer cents. No floats, no drift, every entry accounted for.",
  },
  {
    icon: SignalIcon,
    title: "Live market rates",
    body: "Priced from live U.S. Treasury auctions and FRED policy rates — the same numbers scrolling above.",
  },
] as const;

const STEPS = [
  {
    n: "01",
    title: "See live rates",
    body: "Open the demo to the real rate environment — SOFR, fed funds, and the latest bill auctions, fetched live.",
  },
  {
    n: "02",
    title: "Build a T-bill ladder",
    body: "Size a ladder against a sample balance and watch the blended yield and maturity schedule update instantly.",
  },
  {
    n: "03",
    title: "Approve and settle",
    body: "Propose a transfer, approve it as a second party, and watch it settle to the cent in the audited ledger.",
  },
] as const;

export default async function LandingPage() {
  const rates = await getRatesBundle();
  const bill = thirteenWeekBillYield(rates.auctions);

  const ticks: RateTick[] = [
    { label: "SOFR", value: rates.policy.sofr.value, asOf: rates.policy.sofr.asOf },
    {
      label: "Fed funds (effective)",
      value: rates.policy.effectiveFedFunds.value,
      asOf: rates.policy.effectiveFedFunds.asOf,
    },
    {
      label: "13-week bill (BEY)",
      value: bill.beyPct,
      asOf: bill.asOf,
    },
    {
      label: "3-month bill",
      value: rates.bills.threeMonth.value,
      asOf: rates.bills.threeMonth.asOf,
    },
    {
      label: "6-month bill",
      value: rates.bills.sixMonth.value,
      asOf: rates.bills.sixMonth.asOf,
    },
    {
      label: "30-year mortgage",
      value: rates.mortgage30Year.value,
      asOf: rates.mortgage30Year.asOf,
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex-1">
        {/* ---- Hero (the aurora sits behind the header too, so the top of
             the page reads as one glowing field, not a flat nav bar). ---- */}
        <section className="relative overflow-hidden">
          <div className="aurora" aria-hidden />

          <header
            data-testid="landing-auth-nav"
            className="relative z-10 mx-auto flex w-full max-w-6xl items-center gap-4 px-6 pt-5"
          >
            <div className="flex items-center gap-2">
              <LogoMark className="h-5" />
              <span className="text-[15px] font-semibold tracking-tight">idle</span>
            </div>
            <div className="ml-auto flex items-center gap-4">
              <Link
                href="/pricing"
                data-testid="landing-pricing"
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                Pricing
              </Link>
              <AuthNav />
            </div>
          </header>

          <div className="relative z-10 mx-auto grid w-full max-w-6xl items-start gap-10 px-6 pt-10 pb-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14 lg:pt-12">
            <section className="flex flex-col gap-6">
              <span className="w-fit rounded-full border bg-card/60 px-2.5 py-0.5 text-xs text-muted-foreground backdrop-blur">
                Demo — simulated ledger, live market rates
              </span>

              <div className="flex flex-col gap-3">
                <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                  Your startup&apos;s idle cash, at live market rates
                </h1>
                <p className="text-muted-foreground text-pretty">
                  Idle cash is a silent expense: checking earns next to nothing
                  while T-bills pay real yield. <b>Idle is treasury automation for
                  startups</b> — T-bill ladders, maker-checker transfer controls, and
                  a to-the-cent ledger, priced from live U.S. Treasury rates.
                </p>
              </div>

              <div className="relative overflow-hidden rounded-xl border bg-card/70 p-5 shadow-sm ring-1 ring-chart-1/10 backdrop-blur">
                <div
                  aria-hidden
                  className="pointer-events-none absolute -top-16 -right-10 size-40 rounded-full bg-chart-1/20 blur-3xl"
                />
                <LiveForgoneCounter bill={bill} />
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
                <Link
                  href={DOCS_URL}
                  className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  <BookOpenIcon className="size-4" /> Read how it&apos;s built
                </Link>
              </div>
            </section>

            {/* Right rail carries the screenshot and the interactive widget so
                both columns fill their height — no dead space around the art. */}
            <div className="flex flex-col gap-6">
              <figure
                aria-label="Dashboard preview"
                className="float sheen overflow-hidden rounded-xl border shadow-2xl ring-1 ring-black/5 max-lg:hidden dark:ring-white/10"
              >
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
              </figure>

              <Card size="sm">
                <CardContent>
                  <YourNumber bill={bill} />
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* ---- Live rates marquee --------------------------------------- */}
        <RatesTicker ticks={ticks} source={rates.source} />

        {/* ---- How it works --------------------------------------------- */}
        <section className="mx-auto w-full max-w-6xl px-6 py-16 sm:py-20">
          <Reveal className="mb-10 flex flex-col gap-2">
            <span className="text-xs font-medium tracking-wide text-chart-1 uppercase">
              How it works
            </span>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              From idle cash to a settled ladder in three moves
            </h2>
          </Reveal>
          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <Reveal key={step.n} delayMs={i * 90}>
                <div className="flex h-full flex-col gap-3 rounded-xl border bg-card/50 p-6">
                  <span className="text-sm font-semibold tabular-nums text-chart-1">
                    {step.n}
                  </span>
                  <h3 className="text-lg font-semibold tracking-tight">{step.title}</h3>
                  <p className="text-sm text-muted-foreground text-pretty">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---- Capabilities --------------------------------------------- */}
        <section className="border-t bg-card/30">
          <div className="mx-auto w-full max-w-6xl px-6 py-16 sm:py-20">
            <Reveal className="mb-10 flex flex-col gap-2">
              <span className="text-xs font-medium tracking-wide text-chart-1 uppercase">
                What&apos;s inside
              </span>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Treasury infrastructure, not a spreadsheet
              </h2>
            </Reveal>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {CAPABILITIES.map((cap, i) => (
                <Reveal key={cap.title} delayMs={i * 80}>
                  <div className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-6 transition-transform duration-300 hover:-translate-y-1">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-chart-1/10 text-chart-1">
                      <cap.icon className="size-5" />
                    </span>
                    <h3 className="font-semibold tracking-tight">{cap.title}</h3>
                    <p className="text-sm text-muted-foreground text-pretty">{cap.body}</p>
                  </div>
                </Reveal>
              ))}
            </div>

            <Reveal className="mt-12 flex flex-wrap items-center gap-4">
              <TrackedLink
                href="/dashboard"
                event="demo_opened"
                className={buttonVariants({ size: "lg" })}
              >
                Try the live demo <ArrowRightIcon data-icon="inline-end" />
              </TrackedLink>
              <span className="text-sm text-muted-foreground">
                No sign-up — the demo opens on a sample company at live rates.
              </span>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
