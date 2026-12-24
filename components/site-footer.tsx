/**
 * The legal line, rendered at the bottom of every surface (app shell,
 * landing, share, legal pages). One sentence each: Idle is fictional, nothing
 * moves real money, not advice, no affiliation — plus the doors into the legal
 * surface itself (disclosures, terms, privacy), so no page is more than one
 * click from the full boundaries.
 */

import Link from "next/link";
import { FICTION_NOTICE } from "@/components/fiction-notice";
import { TrackedLink } from "@/components/track-link";

// The public "how it's built" reference. The source repository is private,
// so every surface that used to link the GitHub README points here instead.
export const DOCS_URL = "/docs";

// Idle is fictional, so every call to action leads to the public demo. There
// is no sign-up, waitlist or checkout to send anyone to.
export const DEMO_URL = "/dashboard";

export function SiteFooter() {
  return (
    <footer
      data-testid="site-footer"
      className="border-t px-4 py-4 text-xs text-muted-foreground md:px-6"
    >
      <p className="mx-auto max-w-5xl">
        {FICTION_NOTICE}{" "}
        Nothing here moves real money, and nothing here is investment advice.
        Not affiliated with or endorsed by any institution mentioned.{" "}
        <TrackedLink
          href={DEMO_URL}
          event="demo_opened"
          eventLocation="footer"
          className="underline underline-offset-4 hover:text-foreground"
        >
          Open the demo
        </TrackedLink>
        {" · "}
        <Link
          href="/pricing"
          className="underline underline-offset-4 hover:text-foreground"
        >
          Pricing
        </Link>
        {" · "}
        <Link
          href="/about"
          className="underline underline-offset-4 hover:text-foreground"
        >
          About
        </Link>
        {" · "}
        <Link
          href={DOCS_URL}
          className="underline underline-offset-4 hover:text-foreground"
        >
          Docs
        </Link>
        {" · "}
        <Link
          href="/disclosures"
          data-testid="footer-disclosures"
          className="underline underline-offset-4 hover:text-foreground"
        >
          Product status &amp; disclosures
        </Link>
        {" · "}
        <Link
          href="/legal/terms"
          className="underline underline-offset-4 hover:text-foreground"
        >
          Terms
        </Link>
        {" · "}
        <Link
          href="/legal/privacy"
          className="underline underline-offset-4 hover:text-foreground"
        >
          Privacy
        </Link>
        .
      </p>
    </footer>
  );
}
