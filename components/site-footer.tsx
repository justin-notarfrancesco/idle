/**
 * The legal line, rendered at the bottom of every surface (app shell,
 * landing, share). One sentence each: who Idle is, what the demo is, not
 * advice, no affiliation — the same boundaries the about dialog spells out
 * at length.
 */

export const GITHUB_URL = "https://github.com/justin-notarfrancesco/idle";

// Interim waitlist channel until real email capture ships; every
// "join the waitlist" CTA routes here so there is one place to swap.
export const WAITLIST_URL =
  "mailto:justin@notar.nyc?subject=Idle%20early%20access";

export function SiteFooter() {
  return (
    <footer
      data-testid="site-footer"
      className="border-t px-4 py-4 text-xs text-muted-foreground md:px-6"
    >
      <p className="mx-auto max-w-5xl">
        Idle builds treasury automation for startups. This site runs Idle&apos;s
        interactive demo — a sample ledger priced from live public rate data.
        Nothing here moves real money, and nothing here is investment advice.
        Not affiliated with or endorsed by any institution mentioned.{" "}
        <a
          href={WAITLIST_URL}
          className="underline underline-offset-4 hover:text-foreground"
        >
          Join the waitlist
        </a>
        {" · "}
        <a
          href={GITHUB_URL}
          className="underline underline-offset-4 hover:text-foreground"
        >
          MIT-licensed source
        </a>
        .
      </p>
    </footer>
  );
}
