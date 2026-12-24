import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LogoMark } from "@/components/logo";
import { FictionNotice } from "@/components/fiction-notice";
import { SiteFooter } from "@/components/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CONTACT_EMAIL } from "@/lib/billing";

/**
 * The About page: that Idle is fictional, the idea it is built around, which
 * parts are real, and who made it.
 */

export const metadata: Metadata = {
  title: "About · Idle",
  description:
    "Idle is a made-up company and a working treasury demo. The rates and the math are real; the money isn't.",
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
          <FictionNotice>
            There is nothing to sign up for, buy or invest in.
          </FictionNotice>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">The idea</h2>
          <p className="text-sm text-muted-foreground">
            Idle imagines the company that would fix this.{" "}
            <b className="text-foreground">
              The math that measures the cost is real; the company that would
              act on it is not.
            </b>{" "}
            The yield-lost figures use current FRED and U.S. Treasury rates in
            the{" "}
            <Link href="/dashboard" className="underline">
              interactive demo
            </Link>
            , on a sample company with a simulated ledger. Idle does not
            hold, move or invest anyone&apos;s money.
          </p>
          <p className="text-sm text-muted-foreground">
            The code is written to the standard a real treasury tool would
            need: integer-cents money math that reconciles to the cent,
            transfer controls modeled as a pure state machine with dual
            approval, an append-only audit log, and the Treasury&apos;s own
            bond-equivalent-yield formulas rather than approximations, all
            covered by automated tests.{" "}
            <Link href="/docs" className="underline">
              Read how it&apos;s built
            </Link>
            .
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">
            What&apos;s real and what isn&apos;t
          </h2>
          <p className="text-sm text-muted-foreground">
            <b className="text-foreground">Real</b> — the market rates, the
            money and yield math, the ledger and transfer rules, and the tests.{" "}
            <b className="text-foreground">Not real</b> — Idle as a business,
            Meridian Robotics and everyone in it, every balance and transfer in
            the demo, and the{" "}
            <Link href="/pricing" className="underline">
              pricing page
            </Link>
            , where nothing is for sale. The full list is on the{" "}
            <Link href="/disclosures" className="underline">
              product status &amp; disclosures
            </Link>{" "}
            page.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Who made this</h2>
          <Card size="sm">
            <CardContent className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">Justin Notarfrancesco</p>
              <p className="text-sm text-muted-foreground">
                Designed and built Idle as a portfolio project: product,
                engineering and writing.{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="underline hover:text-foreground"
                >
                  {CONTACT_EMAIL}
                </a>
              </p>
            </CardContent>
          </Card>
        </section>

        <section className="flex flex-wrap items-center gap-3">
          <Link href="/dashboard" className={buttonVariants({ size: "lg" })}>
            Try the live demo <ArrowRightIcon data-icon="inline-end" />
          </Link>
          <Link
            href="/treasury#ladder"
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            Build a T-bill ladder
          </Link>
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=Idle`}
            className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Email me
          </a>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
