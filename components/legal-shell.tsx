import type { ReactNode } from "react";
import Link from "next/link";
import { AuthNav } from "@/components/auth-nav";
import { FictionNotice } from "@/components/fiction-notice";
import { LogoMark } from "@/components/logo";
import { SiteFooter } from "@/components/site-footer";

/**
 * The shared frame for the legal surface (/legal/terms, /legal/privacy,
 * /disclosures): the same header and footer as the pricing page, a notice
 * every one of these documents must carry, and hand-styled prose helpers (no typography plugin in this repo).
 *
 * The notice is not decoration — docs/compliance.md requires these pages to
 * say that Idle is fictional and that no lawyer has reviewed them.
 */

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
        <FictionNotice>
          No lawyer has reviewed this page and it is not legal advice. It
          describes what this website actually does.
        </FictionNotice>
        {children}
      </main>

      <SiteFooter />
    </div>
  );
}
