import type { ReactNode } from "react";
import Link from "next/link";
import { ScaleIcon } from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LogoMark } from "@/components/logo";
import { SiteFooter } from "@/components/site-footer";

/**
 * The shared frame for the legal surface (/legal/terms, /legal/privacy,
 * /disclosures): the same header and footer as the pricing page, a draft
 * banner that every one of these documents must carry until counsel signs
 * off, and hand-styled prose helpers (no typography plugin in this repo).
 *
 * The draft banner is not decoration — docs/compliance.md requires all
 * legal output to be marked "draft — for review by counsel." Removing it
 * happens in the PR where counsel-approved text lands, not before.
 */

export function DraftNotice() {
  return (
    <aside
      data-testid="draft-notice"
      className="flex items-start gap-3 rounded-lg border bg-muted/50 px-4 py-3 text-sm"
    >
      <ScaleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className="text-muted-foreground">
        <b className="text-foreground">Draft — for review by counsel.</b> This
        document was prepared without a lawyer, is not legal advice, and is
        published for transparency while Idle is pre-launch. The guardrails it
        reflects live in{" "}
        <a
          href="https://github.com/justin-notarfrancesco/idle/blob/main/docs/compliance.md"
          className="underline underline-offset-4 hover:text-foreground"
        >
          docs/compliance.md
        </a>
        .
      </p>
    </aside>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export function LegalShell({
  title,
  updated,
  children,
}: {
  title: string;
  /** ISO date of the last substantive edit, rendered as "Last updated". */
  updated: string;
  children: ReactNode;
}) {
  const updatedLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(`${updated}T00:00:00Z`));

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 pt-5">
        <Link href="/" className="flex items-center gap-2">
          <LogoMark className="h-5" />
          <span className="text-[15px] font-semibold tracking-tight">idle</span>
        </Link>
        <AuthNav />
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 pt-10 pb-14 [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-foreground [&_li]:text-sm [&_li]:text-muted-foreground [&_p]:text-sm [&_p]:text-muted-foreground [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
        <div className="flex flex-col gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {title}
          </h1>
          <p className="text-xs">Last updated {updatedLabel}</p>
        </div>
        <DraftNotice />
        {children}
      </main>

      <SiteFooter />
    </div>
  );
}
