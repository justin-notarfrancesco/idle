import type { Metadata } from "next";
import Link from "next/link";
import { LegalSection, LegalShell } from "@/components/legal-shell";
import { SALES_EMAIL } from "@/lib/billing";

/**
 * Terms of Service — a counsel-review draft (the shell renders the required
 * banner). The substance must track reality: what the demo is, what a
 * workspace is, how Stripe billing behaves, and the capability boundaries
 * from docs/compliance.md. Anything here that promises more than the
 * codebase delivers is a bug of the same severity as a false pricing claim.
 */

export const metadata: Metadata = {
  title: "Terms of Service · Idle",
  description:
    "Idle's Terms of Service (draft, for review by counsel): the demo, workspaces, billing, acceptable use, and what Idle is not — a bank, broker-dealer, or investment adviser.",
};

export default function TermsPage() {
  return (
    <LegalShell title="Terms of Service" updated="2026-07-18">
      <LegalSection title="1. Who we are, and what these terms cover">
        <p>
          These terms govern your use of Idle — the website, the interactive
          demo, and workspace accounts (together, the &ldquo;Service&rdquo;)
          operated by Idle (&ldquo;Idle&rdquo;, &ldquo;we&rdquo;,
          &ldquo;us&rdquo;). By using the Service you agree to these terms;
          if you use it on behalf of a company, you agree on that
          company&apos;s behalf and represent that you may do so.
        </p>
      </LegalSection>

      <LegalSection title="2. What Idle is — and is not">
        <p>
          Idle is <b className="text-foreground">software</b>: treasury
          analytics and record-keeping for startups. Idle is{" "}
          <b className="text-foreground">
            not a bank, not a broker-dealer, not an investment adviser, and
            not a money transmitter or custodian
          </b>
          . At its current footing the Service does not hold, move, or invest
          money or securities for anyone, and nothing in it is investment,
          legal, tax, or accounting advice. Capabilities that require a
          licensed partner — moving customer funds, purchasing T-bills — do
          not exist in the product and will not before that footing exists.
          The full map is public in our{" "}
          <Link href="/disclosures">disclosures</Link>.
        </p>
      </LegalSection>

      <LegalSection title="3. The demo">
        <p>
          The Meridian Robotics demo is free, requires no account, and runs
          entirely on simulated data: a sample company with a deterministic
          ledger seeded in your browser, priced from live public market
          rates. Its transfers, accounts, and T-bill positions are
          simulations; no real accounts exist and nothing in the demo moves
          real money. Demo state lives in your browser&apos;s local storage
          and never reaches our servers.
        </p>
      </LegalSection>

      <LegalSection title="4. Accounts and workspaces">
        <p>
          Signing up (currently waitlist-gated) creates an account through
          our authentication provider, Clerk. Workspaces are organizations:
          you may create one, invite teammates, and assign roles (owner,
          admin, viewer). You are responsible for the accuracy of what you
          enter, for the actions taken under your account, and for keeping
          your credentials secure. Data you record in a workspace is yours;
          you grant us the license needed to store, process, and display it
          in order to operate the Service.
        </p>
        <ul>
          <li>
            Workspace actions are recorded in an append-only audit log —
            who did what, when, and from where (client IP and coarse
            browser/OS family) — because a treasury tool without an audit
            trail is not one.
          </li>
          <li>
            Role limits are enforced server-side: for example, viewers
            cannot initiate transfers.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Plans and billing">
        <p>
          Starter is free. Paid plans (Growth, Scale) are billed as monthly
          subscriptions through Stripe; card details go to Stripe and never
          touch our servers. You can cancel any time from the billing
          portal. When a subscription ends, the workspace drops back to
          Starter and its limits — nothing is deleted. Prices, seat limits,
          and what each plan includes (marked <i>live</i> or{" "}
          <i>coming soon</i>, truthfully) are on the{" "}
          <Link href="/pricing">pricing page</Link>. We may change prices
          with notice before your next billing cycle.
        </p>
      </LegalSection>

      <LegalSection title="6. Acceptable use">
        <p>You agree not to:</p>
        <ul>
          <li>
            break the law, or use the Service to launder money, evade
            sanctions, or misrepresent financial records;
          </li>
          <li>
            probe, breach, or overload the Service, or access another
            organization&apos;s data;
          </li>
          <li>
            misrepresent the Service — for example, presenting demo output
            as real account data, or Idle&apos;s analytics as investment
            advice;
          </li>
          <li>resell or white-label the Service without our agreement.</li>
        </ul>
        <p>
          We may suspend or terminate accounts that violate these terms.
          You may stop using the Service and delete your account at any
          time.
        </p>
      </LegalSection>

      <LegalSection title="7. Market data and third-party services">
        <p>
          Rates shown in the Service are public data from third parties
          (FRED, the U.S. Treasury), fetched server-side, cached, and shown
          with per-figure &ldquo;as of&rdquo; dates; when an upstream is
          unavailable the Service may fall back to a labeled snapshot. We
          do not guarantee that market data is accurate, complete, or
          current, and Idle is not affiliated with or endorsed by any data
          source or institution named in the product. The Service also
          depends on providers we build on — Clerk (identity), Stripe
          (payments), Neon (database), Vercel (hosting).
        </p>
      </LegalSection>

      <LegalSection title="8. Intellectual property">
        <p>
          Idle&apos;s source code, name, and branding are ours. These terms
          grant you access to the hosted Service, not a license to the code.
          The repository is no longer publicly published; copies of the code
          obtained while it was published under the MIT license remain
          governed by that license, which was never a license to pass a
          deployment off as Idle.
        </p>
      </LegalSection>

      <LegalSection title="9. Disclaimers">
        <p>
          The Service is provided <b className="text-foreground">as is</b>,
          without warranties of any kind, express or implied — including
          merchantability, fitness for a particular purpose, and
          non-infringement. Figures the Service computes (yield-lost
          estimates, ladder projections) are educational math on public
          rates, not predictions, offers, or recommendations. You are
          responsible for your own financial decisions.
        </p>
      </LegalSection>

      <LegalSection title="10. Limitation of liability">
        <p>
          To the maximum extent the law allows, Idle will not be liable for
          indirect, incidental, special, consequential, or punitive damages,
          or for lost profits, revenue, or data, arising from your use of
          the Service. Our total liability for any claim is capped at the
          greater of $100 and the amount you paid us in the twelve months
          before the claim. Some jurisdictions limit these exclusions;
          where they do, they apply to the fullest extent permitted.
        </p>
      </LegalSection>

      <LegalSection title="11. Changes, governing law, contact">
        <p>
          We may update these terms; material changes will be announced on
          this page (and, for account holders, by email) before they take
          effect. Continued use after the effective date is acceptance.
          Governing law and venue:{" "}
          <b className="text-foreground">
            to be determined with counsel before these terms leave draft
          </b>
          . Questions: <a href={`mailto:${SALES_EMAIL}`}>{SALES_EMAIL}</a>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
