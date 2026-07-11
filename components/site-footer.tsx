/**
 * The legal line, rendered at the bottom of every surface (app shell,
 * landing, share). One sentence each: demo, not advice, no affiliation —
 * the same boundaries the about dialog spells out at length.
 */

export const GITHUB_URL = "https://github.com/justin-notarfrancesco/idle";

export function SiteFooter() {
  return (
    <footer
      data-testid="site-footer"
      className="border-t px-4 py-4 text-xs text-muted-foreground md:px-6"
    >
      <p className="mx-auto max-w-5xl">
        Idle is a portfolio demo — a simulated ledger priced from live public
        rate data. Nothing here moves real money, and nothing here is
        investment advice. Not affiliated with or endorsed by any institution
        mentioned.{" "}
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
