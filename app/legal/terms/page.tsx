import type { Metadata } from "next";
import Link from "next/link";
import { LegalSection, LegalShell } from "@/components/legal-shell";
import { CONTACT_EMAIL } from "@/lib/billing";

/**
 * Terms of Service (the shell renders the fictional-company notice). The
 * substance must track reality: who actually runs this site, what the demo
 * is, that accounts and purchases are closed, and the capability boundaries
 * from docs/compliance.md. Anything here that promises more than the
 * codebase delivers is a bug of the same severity as a false pricing claim.
 */

export const metadata: Metadata = {
  title: "Terms of Service · Idle",
  description:
    "Terms for using the Idle demo, a portfolio project. Idle is a fictional company: not a bank, broker-dealer, or investment adviser.",
};

export default function TermsPage() {
  return (
    <LegalShell title="Terms of Service" updated="2026-12-24">
      <LegalSection title="1. Who runs this, and what these terms cover">
        <p>
          Idle is a fictional company. This website, the interactive demo, and
          the existing workspace accounts (together, the
          &ldquo;Service&rdquo;) are a personal portfolio project, run by
          its author (&ldquo;I&rdquo;, &ldquo;me&rdquo;). No company
          called Idle is behind them. By using the Service you agree to these
          terms.
        </p>
      </LegalSection>

      <LegalSection title="2. What Idle is — and is not">
        <p>
          Idle is a{" "}
          <b className="text-foreground">software demonstration</b>: treasury
          analytics and record-keeping, shown on a sample company. Idle is{" "}
          <b className="text-foreground">
            not a bank, not a broker-dealer, not an investment adviser, and
            not a money transmitter or custodian
          </b>
          . The Service does not hold, move, or invest
          money or securities for anyone, and nothing in it is investment,
          legal, tax, or accounting advice. Moving money and
          buying T-bills are only ever simulated here. The full list is in
          the{" "}
          <Link href="/disclosures">disclosures</Link>.
        </p>
      </LegalSection>

      <LegalSection title="3. The demo">
        <p>
          The Meridian Robotics demo is free, requires no account, and runs
          entirely on simulated data: a sample company with a deterministic
          ledger seeded in your browser, priced from real public market
          rates. Its transfers, accounts, and T-bill positions are
          simulations; no real accounts exist and nothing in the demo moves
          real money. Demo state lives in your browser&apos;s local storage
          and never reaches the server.
        </p>
      </LegalSection>

      <LegalSection title="4. Accounts and workspaces">
        <p>
          New accounts are closed: there is no sign-up, waitlist or
          invitation. This section applies only to accounts that already
          exist, held through the authentication provider Clerk. Do not enter
          real financial records in a workspace. You are responsible for the
          actions taken under your account and for keeping your credentials
          secure. Data you record in a workspace is yours; you grant me the
          license needed to store, process, and display it in order to
          operate the Service.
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

      <LegalSection title="5. Nothing is for sale">
        <p>
          The plans and prices on the{" "}
          <Link href="/pricing">pricing page</Link> are illustrative. They
          are not an offer, there is no checkout, and the Service does not
          take payments. The billing code runs in Stripe&apos;s test mode,
          which cannot charge a real card.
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
          <li>resell or white-label the Service without my agreement.</li>
        </ul>
        <p>
          I may suspend or terminate accounts that violate these terms.
          You may stop using the Service and delete your account at any
          time.
        </p>
      </LegalSection>

      <LegalSection title="7. Market data and third-party services">
        <p>
          Rates shown in the Service are public data from third parties
          (FRED, the U.S. Treasury), fetched server-side, cached, and shown
          with per-figure &ldquo;as of&rdquo; dates; when an upstream is
          unavailable the Service may fall back to a labeled snapshot. I
          do not guarantee that market data is accurate, complete, or
          current, and Idle is not affiliated with or endorsed by any data
          source or institution named in the product. The Service also
          depends on other providers — Clerk (identity), Stripe
          (billing, test mode), Plaid (bank data, sandbox), Neon (database), Vercel (hosting).
        </p>
      </LegalSection>

      <LegalSection title="8. Intellectual property">
        <p>
          Idle&apos;s source code, name, and branding are mine. These terms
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
          To the maximum extent the law allows, I will not be liable for
          indirect, incidental, special, consequential, or punitive damages,
          or for lost profits, revenue, or data, arising from your use of
          the Service. My total liability for any claim is capped at
          $100. Some jurisdictions limit these exclusions;
          where they do, they apply to the fullest extent permitted.
        </p>
      </LegalSection>

      <LegalSection title="11. Changes, governing law, contact">
        <p>
          I may update these terms; material changes will be announced on
          this page (and, for account holders, by email) before they take
          effect. Continued use after the effective date is acceptance.
          Questions: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
