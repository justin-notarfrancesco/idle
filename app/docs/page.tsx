import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, ClockIcon } from "lucide-react";
import { AuthNav } from "@/components/auth-nav";
import { LogoMark } from "@/components/logo";
import { SiteFooter, WAITLIST_URL } from "@/components/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { SALES_EMAIL } from "@/lib/billing";

/**
 * The public documentation — the canonical "how it works and how it's built"
 * reference now that the source repository is private. Everything the README
 * used to tell the public lives here instead, under the same honesty rules
 * as every other surface: present tense means shipped, and the demo's
 * simulations are labeled as simulations.
 */

export const metadata: Metadata = {
  title: "Docs · Idle",
  description:
    "How Idle works and how it's built: the interactive demo, what's live versus roadmap, the money and yield math, the transfer state machine, security and data handling, and plans.",
};

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "quickstart", label: "Quickstart" },
  { id: "product-status", label: "Product status" },
  { id: "the-demo", label: "The demo: real vs. simulated" },
  { id: "how-its-built", label: "How it's built" },
  { id: "security", label: "Security & data" },
  { id: "plans", label: "Plans" },
  { id: "compliance", label: "Compliance & disclosures" },
  { id: "source", label: "Source access" },
] as const;

function DocsSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-3">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function StatusItem({
  live,
  children,
}: {
  live: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-2.5">
      {live ? (
        <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-chart-1" />
      ) : (
        <ClockIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground/70"
        />
      )}
      <span>{children}</span>
    </li>
  );
}

export default function DocsPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 pt-5">
        <Link href="/" className="flex items-center gap-2">
          <LogoMark className="h-5" />
          <span className="text-[15px] font-semibold tracking-tight">idle</span>
        </Link>
        <AuthNav />
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 gap-10 px-6 pt-10 pb-14">
        <nav
          aria-label="Documentation sections"
          className="sticky top-8 hidden h-fit w-48 shrink-0 flex-col gap-1 self-start lg:flex"
        >
          {SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {section.label}
            </a>
          ))}
        </nav>

        <article className="flex min-w-0 max-w-3xl flex-col gap-10 [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-foreground [&_li]:text-sm [&_li]:text-muted-foreground [&_p]:text-sm [&_p]:text-muted-foreground">
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">
              Documentation
            </h1>
            <p className="!text-base text-pretty">
              What Idle is, what&apos;s live versus roadmap, and how it&apos;s
              built. Two rules bind every page here: a capability is described
              in the present tense only if it is shipped and enforced in the
              codebase, and everything simulated says so.
            </p>
          </div>

          <DocsSection id="overview" title="Overview">
            <p>
              Idle is treasury automation for startups. Cash in a startup
              checking account earns roughly nothing while short-dated
              Treasury bills pay real yield — at published rates, a few
              million dollars of idle cash forgoes tens of thousands of
              dollars a year. Idle quantifies that number live, against real
              market data, and is building the tooling to act on it: T-bill
              ladder planning, maker-checker transfer controls, and an
              append-only audit trail, designed for a startup CFO rather than
              a bank&apos;s treasury desk.
            </p>
            <p>
              Today that means: an interactive demo on a sample company
              (Meridian Robotics), real workspaces with organizations, roles,
              and an audit log, and read-only bank connections via Plaid
              (currently sandbox) that run Idle&apos;s analytics against your
              actual balances. Idle does not hold, move, or invest customer
              funds — moving real money requires a licensed partner, and that
              is roadmap, not product. See{" "}
              <a href="#product-status">product status</a> for the precise
              line.
            </p>
          </DocsSection>

          <DocsSection id="quickstart" title="Quickstart">
            <p>
              The fastest way to understand Idle is the demo — no account, no
              card, nothing to install. It is the full product on a simulated
              ledger, priced from real FRED and U.S. Treasury rates:
            </p>
            <ul className="flex list-disc flex-col gap-1.5 pl-5">
              <li>
                <b className="text-foreground">See real rates</b> — SOFR, the
                effective fed funds rate, T-bill auction results by CUSIP, and
                the daily yield curve, each with its own &ldquo;as of&rdquo;
                date.
              </li>
              <li>
                <b className="text-foreground">Build a T-bill ladder</b> —
                slice a balance across maturities; the rungs reconcile to the
                input to the cent.
              </li>
              <li>
                <b className="text-foreground">Approve and settle</b> — run a
                transfer through dual approval, the 2 PM ET cutoff, and
                settlement, then advance the demo clock to watch it post.
              </li>
            </ul>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/dashboard"
                className={buttonVariants({ size: "sm" })}
              >
                Open the demo <ArrowRightIcon data-icon="inline-end" />
              </Link>
              <Link
                href={WAITLIST_URL}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Join the waitlist
              </Link>
            </div>
          </DocsSection>

          <DocsSection id="product-status" title="Product status">
            <p>
              The honest split, kept in lockstep with the codebase (the{" "}
              <Link href="/disclosures">disclosures page</Link> is the
              compliance rendering of the same facts):
            </p>
            <ul className="flex list-none flex-col gap-2 pl-0">
              <StatusItem live>
                <b className="text-foreground">The interactive demo</b> — the
                full product on Meridian Robotics, a sample company with a
                simulated ledger stored in your browser, priced from live
                public rates.
              </StatusItem>
              <StatusItem live>
                <b className="text-foreground">Real market data</b> — SOFR and
                the effective fed funds rate from FRED; T-bill auctions and
                the daily par yield curve from the U.S. Treasury; degrading to
                a labeled snapshot if an upstream is down.
              </StatusItem>
              <StatusItem live>
                <b className="text-foreground">Workspaces</b> — accounts
                (waitlist-gated), organizations with owner / admin / viewer
                roles and email invitations, a persistent tenant-scoped
                ledger, and an append-only, CSV-exportable audit log.
              </StatusItem>
              <StatusItem live>
                <b className="text-foreground">Read-only bank connections</b>{" "}
                — via Plaid: balances and transactions only, no money movement
                possible. The yield-lost counter and ladder planner compute
                against your actual cash. Runs against Plaid&apos;s sandbox —
                labeled in-product — until counsel confirms the privacy
                footing for production bank data.
              </StatusItem>
              <StatusItem live>
                <b className="text-foreground">Subscription billing</b> —
                Stripe Checkout and the customer portal, in test mode until
                counsel review completes.
              </StatusItem>
              <StatusItem live={false}>
                <b className="text-foreground">Moving customer funds</b> —
                requires a licensed partner (a BaaS/partner bank) or
                money-transmitter licensing. Transfers exist only in the demo,
                on simulated data, until that footing exists.
              </StatusItem>
              <StatusItem live={false}>
                <b className="text-foreground">
                  Purchasing T-bills for customers
                </b>{" "}
                — requires a broker-dealer partner or registration. The ladder
                tool is planning math until then.
              </StatusItem>
            </ul>
          </DocsSection>

          <DocsSection id="the-demo" title="The demo: real vs. simulated">
            <p>
              The demo runs the same code real balances run on; only the data
              is sample data. Nothing leaves your machine — the demo ledger
              lives in your browser&apos;s local storage, and no real accounts
              exist.
            </p>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left">
                    <th className="px-3 py-2 font-medium">Real</th>
                    <th className="px-3 py-2 font-medium">Simulated</th>
                  </tr>
                </thead>
                <tbody className="text-muted-foreground [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">
                  <tr className="border-b">
                    <td>
                      SOFR and the effective fed funds rate, from FRED
                    </td>
                    <td>
                      Meridian Robotics, the sample company, and everyone who
                      works there
                    </td>
                  </tr>
                  <tr className="border-b">
                    <td>
                      T-bill auction results (discount + investment rates, by
                      CUSIP), from Treasury FiscalData and TreasuryDirect
                    </td>
                    <td>
                      The double-entry ledger: ~6 months of deterministic
                      history, seeded and stored in your browser
                    </td>
                  </tr>
                  <tr className="border-b">
                    <td>The daily par yield curve, from treasury.gov</td>
                    <td>
                      Transfers and settlement — a state machine with a 2 PM
                      ET cutoff, dual approval, and banking days
                    </td>
                  </tr>
                  <tr className="border-b">
                    <td>
                      All the math: bond-equivalent yield, accrual,
                      allocation, day-count conventions
                    </td>
                    <td>
                      The &ldquo;bank connection&rdquo;: a simulated network
                      layer (add <code>?chaos=1</code> for a 20% failure rate)
                    </td>
                  </tr>
                  <tr>
                    <td>
                      The yield-lost figures — the real opportunity cost at
                      today&apos;s rates
                    </td>
                    <td>
                      The demo clock: advance time to watch transfers settle
                      and bills mature
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </DocsSection>

          <DocsSection id="how-its-built" title="How it's built">
            <div className="flex flex-col gap-2">
              <h3 className="font-medium">
                Money is integer cents — floats never enter
              </h3>
              <p>
                Every amount in the codebase is an integer count of cents held
                in a <code>bigint</code>. Construction is from decimal strings
                or cents only; any operation that could produce a fraction
                takes an explicit rounding mode (banker&apos;s rounding by
                default), so rounding policy is decided once, not at call
                sites. The workhorse primitive is <code>allocate</code>, which
                splits an amount by weights using the largest-remainder
                method — the parts always sum to the input, so a $500,000
                ladder sliced across six maturities reconciles to the cent no
                matter how the sliders land. Property-based tests hold the
                invariant, and CI enforces 100% branch coverage on the money
                and analysis modules.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="font-medium">
                The yield math is the Treasury&apos;s, not an approximation
              </h3>
              <p>
                A T-bill&apos;s published discount rate understates what you
                actually earn (it&apos;s computed actual/360 on face value).
                To compare bills to deposit products, Idle converts to
                bond-equivalent yield exactly as 31 CFR 356 appendix B
                specifies — including the leap-year day count and, for 52-week
                bills, the appendix-B compounding quadratic rather than simple
                annualization. Golden tests pin both paths to published
                auction results.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="font-medium">Transfers are a pure state machine</h3>
              <p>
                Every transition is a pure function: a transfer, its context,
                and the facts go in; a new transfer plus journal entries plus
                audit events — or a typed error — come out. The store applies
                outcomes; nothing else writes. Two controls live in the
                machine itself, where no UI can bypass them: transfers above
                $100,000 require a second approver (the submitter can&apos;t
                approve their own), and settlement can&apos;t happen before
                the settlement date the cutoff rule stamped at initiation.
                Balances are never stored — they&apos;re folded from the
                journal on every render, so a balance can&apos;t drift from
                its entries.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="font-medium">
                Market data: cached, degraded, never faked
              </h3>
              <p>
                FRED and Treasury are free public APIs, so Idle hits them as
                little as possible: server-side only (no API key ever ships to
                the browser), one shared cache refreshed at most every six
                hours, and per-value fallback to a checked-in snapshot when an
                upstream is down — the UI shows a banner and per-figure
                &ldquo;as of&rdquo; dates instead of pretending.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="font-medium">Stack</h3>
              <p>
                Next.js App Router (Cache Components) · TypeScript strict ·
                Tailwind + shadcn/ui · Neon Postgres + Drizzle (customer
                ledger persistence; the demo ledger stays in-browser) · Clerk
                (identity + waitlist) · Stripe (billing) · Plaid (read-only
                bank data) · Vitest + fast-check · Playwright · GitHub
                Actions · Vercel.
              </p>
            </div>
          </DocsSection>

          <DocsSection id="security" title="Security & data handling">
            <ul className="flex list-disc flex-col gap-1.5 pl-5">
              <li>
                <b className="text-foreground">The demo collects nothing.</b>{" "}
                The sample ledger lives in your browser&apos;s local storage;
                nothing leaves your machine.
              </li>
              <li>
                <b className="text-foreground">Tenant scoping by construction.</b>{" "}
                All workspace financial data is scoped to your organization at
                the query layer — cross-organization reads are structurally
                impossible, not merely forbidden.
              </li>
              <li>
                <b className="text-foreground">Append-only audit log.</b>{" "}
                Who did what, when, from where — immutable by database
                trigger, exportable to CSV.
              </li>
              <li>
                <b className="text-foreground">Bank data is read-only.</b>{" "}
                You authenticate at your bank inside Plaid&apos;s flow; Idle
                never sees credentials. Idle stores institution and account
                names, balance snapshots, and transactions. Plaid access
                tokens are stored only as AES-256-GCM ciphertext and are never
                logged; revoking access at your bank fires a webhook that
                wipes the stored token, and disconnecting in-app revokes at
                Plaid first.
              </li>
              <li>
                <b className="text-foreground">Cards never touch Idle.</b>{" "}
                Stripe processes payments; Idle stores only subscription
                status.
              </li>
              <li>
                <b className="text-foreground">No trackers.</b> No analytics
                or advertising trackers exist today; the only cookies are the
                strictly-necessary authentication cookies. Details in the{" "}
                <Link href="/legal/privacy">Privacy Policy</Link>.
              </li>
            </ul>
          </DocsSection>

          <DocsSection id="plans" title="Plans">
            <p>
              The demo is free forever and never gated. Starter (free) is a
              real workspace — one organization, two seats, read-only bank
              balances, yield-lost analytics on real balances. Growth ($49/mo)
              adds unlimited seats, full audit history with export, and ladder
              planning on real balances. Scale is sales-assisted for finance
              teams with security and policy requirements. Every feature on
              the <Link href="/pricing">pricing page</Link> is explicitly
              marked <i>live</i> or <i>coming soon</i>, rendered from the same
              module the server enforces entitlements from — so the pricing
              copy cannot drift from what the product actually does.
            </p>
          </DocsSection>

          <DocsSection id="compliance" title="Compliance & disclosures">
            <p>
              Idle is software. It is not a bank, not a broker-dealer, not an
              investment adviser, and not a money transmitter or custodian.
              It does not hold, move, or invest customer funds, and its
              figures are educational math on public data — information, not
              recommendations. An internal compliance document
              (docs/compliance.md in the source repository) maps exactly what
              Idle may not claim or do until the right footing exists — a
              licensed partner or registration — and every marketing surface,
              this page included, must stay consistent with it. Its public
              rendering is the{" "}
              <Link href="/disclosures">product status &amp; disclosures</Link>{" "}
              page, alongside the <Link href="/legal/terms">Terms</Link> and{" "}
              <Link href="/legal/privacy">Privacy Policy</Link> (all drafts,
              for review by counsel, and labeled as such).
            </p>
          </DocsSection>

          <DocsSection id="source" title="Source access">
            <p>
              The Idle codebase is private. Prospective customers and
              investors doing diligence can request access to the repository —
              including the architecture decision records and the compliance
              guardrails — by emailing{" "}
              <a href={`mailto:${SALES_EMAIL}`}>{SALES_EMAIL}</a>. Every
              product claim in these docs is checkable against it.
            </p>
          </DocsSection>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
