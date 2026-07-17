import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, ClockIcon } from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LogoMark } from "@/components/logo";
import { SiteFooter } from "@/components/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PRICING_TIERS, type TierFeature } from "@/lib/billing";
import { cn } from "@/lib/utils";

/**
 * Pricing, rendered straight from the plan catalog (`lib/billing/plans.ts`)
 * so this page can never promise an entitlement the server doesn't enforce.
 * Every feature is explicitly "live" or "coming soon" — the page's job is to
 * be the honest version of the roadmap, not the optimistic one.
 */

export const metadata: Metadata = {
  title: "Pricing · Idle",
  description:
    "Idle's plans: a free demo and a free Starter workspace today, Growth for teams, Scale for finance teams with security requirements. Live features and roadmap, clearly separated.",
};

function FeatureLine({ feature }: { feature: TierFeature }) {
  const soon = feature.status === "coming_soon";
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
            Coming soon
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
            Idle is early, and this page doesn&apos;t pretend otherwise. Every
            feature below is marked <b>live</b> — shipped and working today —
            or <b>coming soon</b> — on the roadmap, not yet available. The
            demo is free forever and never gated.
          </p>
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
                  href={tier.cta.href}
                  data-testid={`pricing-cta-${tier.id}`}
                  className={cn(
                    buttonVariants({
                      variant: tier.highlight === true ? "default" : "outline",
                      size: "sm",
                    }),
                    "w-full",
                  )}
                >
                  {tier.cta.label}
                  <ArrowRightIcon data-icon="inline-end" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="max-w-3xl text-xs text-muted-foreground">
          <p>
            The fine print, plainly: Idle does not move real money today —
            transfers and T-bill purchases exist in the demo, on sample data.
            Connecting real bank accounts starts read-only. Paid plans are
            billed monthly through Stripe and can be canceled any time from
            the billing portal; when a subscription ends, the workspace drops
            back to Starter and nothing is deleted. Sign-ups are currently
            waitlist-gated.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
