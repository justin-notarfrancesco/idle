import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LogoMark } from "@/components/logo";
import { SiteFooter, WAITLIST_URL } from "@/components/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SALES_EMAIL } from "@/lib/billing";

/**
 * The company page: the thesis, where the product actually stands, and who
 * is building it. Written for an investor or an early customer who wants
 * the honest version — which is the same version everywhere else on the
 * site, because there is only one version.
 */

export const metadata: Metadata = {
  title: "About · Idle",
  description:
    "Idle's thesis: startup treasuries hold idle cash losing real yield. Idle quantifies it today — live rates, real balances read-only via Plaid — and will automate it through licensed partners.",
};

export default function AboutPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 pt-5">
        <Link href="/" className="flex items-center gap-2">
          <LogoMark className="h-5" />
          <span className="text-[15px] font-semibold tracking-tight">idle</span>
        </Link>
        <AuthNav />
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 pt-10 pb-14 [&_a]:underline-offset-4 [&_p]:text-pretty">
        <section className="flex flex-col gap-3">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">
            Idle cash is a silent expense
          </h1>
          <p className="text-muted-foreground">
            A startup raises money and parks it in checking, where it earns
            roughly nothing — while 13-week Treasury bills pay real yield. At
            published rates, a few million dollars of idle cash forgoes tens
            of thousands of dollars a year. Most founders never see that
            number, because nobody shows it to them.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">The thesis</h2>
          <p className="text-sm text-muted-foreground">
            Startup treasuries hold idle cash losing real yield.{" "}
            <b className="text-foreground">
              Idle quantifies it — and will automate it.
            </b>{" "}
            Quantifying is live today: the yield-lost math runs at live FRED
            and U.S. Treasury rates, in the{" "}
            <Link href="/dashboard" className="underline">
              interactive demo
            </Link>{" "}
            and, for signed-in workspaces, against real balances connected
            read-only through Plaid. Automating — actually moving cash into
            T-bill ladders — requires a licensed partner (a partner bank, a
            broker-dealer), and Idle will not ship it before that footing
            exists. That ordering is the strategy, not a limitation: read-only
            insight is the wedge because it needs no custody and earns trust
            first.
          </p>
          <p className="text-sm text-muted-foreground">
            The product is built like the treasury tool it wants to be:
            integer-cents money math that reconciles to the cent, transfer
            controls modeled as a pure state machine with dual approval, an
            append-only audit log, and the Treasury&apos;s own
            bond-equivalent-yield formulas rather than approximations.{" "}
            <Link href="/docs" className="underline">
              Read how it&apos;s built
            </Link>
            .
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">
            Where the product stands
          </h2>
          <p className="text-sm text-muted-foreground">
            We keep one version of the truth, everywhere:{" "}
            <b className="text-foreground">live today</b> — the full
            interactive demo on a sample company, live market data, real
            workspaces with organizations, roles, and an audit log, and
            read-only bank connections (Plaid sandbox, labeled as such)
            feeding yield-lost analytics on actual balances.{" "}
            <b className="text-foreground">Roadmap</b> — custody and money
            movement through licensed partners, and everything the{" "}
            <Link href="/pricing" className="underline">
              pricing page
            </Link>{" "}
            marks &ldquo;coming soon.&rdquo; The precise line between the two
            is public on the{" "}
            <Link href="/disclosures" className="underline">
              product status &amp; disclosures
            </Link>{" "}
            page and changes only when the product does.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Team</h2>
          <Card size="sm">
            <CardContent className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">Justin Notarfrancesco</p>
              <p className="text-sm text-muted-foreground">
                Founder. Building Idle end to end — product, engineering, and
                the compliance discipline that keeps the two honest.{" "}
                <a
                  href={`mailto:${SALES_EMAIL}`}
                  className="underline hover:text-foreground"
                >
                  {SALES_EMAIL}
                </a>
              </p>
            </CardContent>
          </Card>
          <p className="text-sm text-muted-foreground">
            Idle is deliberately early and deliberately honest about it —
            investors and early customers get the same disclosures page
            everyone else does. If that&apos;s the kind of treasury company
            you want to exist, we&apos;d like to talk.
          </p>
        </section>

        <section className="flex flex-wrap items-center gap-3">
          <Link href="/dashboard" className={buttonVariants({ size: "lg" })}>
            Try the live demo <ArrowRightIcon data-icon="inline-end" />
          </Link>
          <Link
            href={WAITLIST_URL}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            Join the waitlist
          </Link>
          <a
            href={`mailto:${SALES_EMAIL}?subject=Idle`}
            className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Or just email us
          </a>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
