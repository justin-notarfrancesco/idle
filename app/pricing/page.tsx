import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, ClockIcon } from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LogoMark } from "@/components/logo";
import { FictionNotice } from "@/components/fiction-notice";
import { DEMO_URL, SiteFooter } from "@/components/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PRICING_TIERS, type TierFeature } from "@/lib/billing";
import { cn } from "@/lib/utils";

/**
 * Pricing, rendered straight from the plan catalog (`lib/billing/plans.ts`)
 * so this page can never promise an entitlement the server doesn't enforce.
 * Every feature is explicitly built or "not built". Idle is fictional, so no
 * plan can be bought and every card leads to the demo (ADR-15).
 */

export const metadata: Metadata = {
  title: "Pricing · Idle",
  description:
    "Sample pricing for Idle, a fictional company. Nothing here is for sale; the interactive demo is free and open to everyone.",
};

function FeatureLine({ feature }: { feature: TierFeature }) {
  const soon = feature.status === "not_built";
  return (
    <li className="flex items-start gap-2 text-sm">
      {soon ? (
        <ClockIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground/70"
        />
      ) : (
        <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-chart-1" />
      )}
      <span className={soon ? "text-muted-foreground" : undefined}>
        {feature.label}
        {soon && (
          <span className="ml-1.5 rounded-full border px-1.5 py-px align-[1px] text-[10px] uppercase tracking-wide text-muted-foreground">
            Not built
          </span>
        )}
      </span>
    </li>
  );
}

export default function PricingPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 pt-5">
        <Link href="/" className="flex items-center gap-2">
          <LogoMark className="h-5" />
          <span className="text-[15px] font-semibold tracking-tight">idle</span>
        </Link>
        <AuthNav />
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 pt-10 pb-14">
        <section className="flex max-w-2xl flex-col gap-3">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">
            Pricing
          </h1>
          <p className="text-muted-foreground text-pretty">
            This page shows what Idle&apos;s plans could look like. A check
            means the feature is built and working in the code; <b>not
            built</b> means it exists only on this page. The demo is free and
            open to everyone.
          </p>
          <FictionNotice>None of these plans can be bought.</FictionNotice>
        </section>

        <section
          aria-label="Plans"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4"
        >
          {PRICING_TIERS.map((tier) => (
            <Card
              key={tier.id}
              data-testid={`pricing-tier-${tier.id}`}
              className={cn(
                "gap-4",
                tier.highlight === true && "border-chart-1/60 shadow-md",
              )}
            >
              <CardContent className="flex flex-1 flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold tracking-tight">
                      {tier.name}
                    </h2>
                    {tier.highlight === true && (
                      <span className="rounded-full border border-chart-1/60 px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                        Most useful
                      </span>
                    )}
                  </div>
                  <p className="text-2xl font-semibold tabular-nums">
                    {tier.priceLabel}
                  </p>
                  <p className="text-sm text-muted-foreground text-pretty">
                    {tier.blurb}
                  </p>
                </div>
                <ul className="flex flex-1 flex-col gap-2">
                  {tier.features.map((feature) => (
                    <FeatureLine key={feature.label} feature={feature} />
                  ))}
                </ul>
                <Link
                  href={DEMO_URL}
                  data-testid={`pricing-cta-${tier.id}`}
                  className={cn(
                    buttonVariants({
                      variant: tier.highlight === true ? "default" : "outline",
                      size: "sm",
                    }),
                    "w-full",
                  )}
                >
                  Open the demo
                  <ArrowRightIcon data-icon="inline-end" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="max-w-3xl text-xs text-muted-foreground">
          <p>
            The fine print, plainly: Idle does not move real money — transfers
            and T-bill purchases exist only in the demo, on sample data. The
            prices are illustrative, there is no checkout, and new accounts
            are closed.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
