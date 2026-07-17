import type { Metadata } from "next";
import Link from "next/link";
import { LegalSection, LegalShell } from "@/components/legal-shell";
import { SALES_EMAIL } from "@/lib/billing";

/**
 * Privacy Policy — a counsel-review draft (banner via the shell). The rule
 * for this page is enumerative honesty: it lists exactly the data the
 * codebase collects today (Clerk identity + waitlist, workspace records in
 * Postgres, Stripe billing ids, coarse audit-log source) and states plainly
 * what does not exist (analytics, ads, sale of data, demo collection).
 * Adding a collection to the product without updating this page is the
 * privacy version of a false pricing claim — see docs/compliance.md.
 */

export const metadata: Metadata = {
  title: "Privacy Policy · Idle",
  description:
    "Idle's Privacy Policy (draft, for review by counsel): what we collect — Clerk account and waitlist data, workspace records, Stripe billing — what we don't, and the cookies we use.",
};

export default function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy" updated="2026-07-17">
      <LegalSection title="1. The short version">
        <p>
          Idle collects the minimum it needs to run a treasury product: who
          you are (via Clerk), what your workspace records (in our
          database), and your subscription state (via Stripe). The public
          demo collects nothing — its ledger lives in your browser. We run
          no analytics or advertising trackers today, we don&apos;t sell
          data, and the only cookies are the ones that keep you signed in.
        </p>
      </LegalSection>

      <LegalSection title="2. What we collect, and where it lives">
        <ul>
          <li>
            <b className="text-foreground">Account and waitlist data (Clerk).</b>{" "}
            When you join the waitlist or sign up, our identity provider
            Clerk collects your email, name, and authentication credentials.
            Idle reads your profile basics and verified email; passwords and
            auth secrets stay with Clerk.
          </li>
          <li>
            <b className="text-foreground">Workspace records (Neon Postgres).</b>{" "}
            Organizations, members, invitations (including invitee email
            addresses), and the financial records your team enters —
            accounts, journal entries, transfers, T-bill positions. This is
            your data; we store and process it to run the Service.
          </li>
          <li>
            <b className="text-foreground">The audit log.</b> Workspace
            actions are recorded append-only: who, what, when, and from
            where — the client IP address and a deliberately coarse
            browser/OS family (e.g. &ldquo;Chrome on macOS&rdquo;). Full
            user-agent strings are never stored. This is a compliance
            record for your organization, not analytics.
          </li>
          <li>
            <b className="text-foreground">Connected bank data (Plaid).</b>{" "}
            If your organization connects a bank account, our data
            aggregator Plaid provides — read-only — the institution name,
            account names, masked account numbers, account types, balances,
            and transactions (date, description, amount). You authenticate
            at your bank inside Plaid&apos;s flow; your bank credentials
            never touch Idle. The access token Plaid issues is stored only
            encrypted (AES-256-GCM) and is discarded when you disconnect or
            revoke access at your bank. Idle cannot move money through a
            connected account. Plaid&apos;s own handling is governed by its{" "}
            <a href="https://plaid.com/legal/#end-user-privacy-policy">
              End User Privacy Policy
            </a>
            .
          </li>
          <li>
            <b className="text-foreground">Billing (Stripe).</b> For paid
            plans we store your organization&apos;s Stripe customer and
            subscription identifiers and subscription status. Card numbers
            go directly to Stripe and never touch our servers.
          </li>
          <li>
            <b className="text-foreground">Operational logs (Vercel).</b>{" "}
            Our hosting provider produces standard server request logs,
            which we use to keep the Service running and secure.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="3. The demo collects nothing">
        <p>
          The Meridian Robotics demo needs no account. Its simulated ledger
          is seeded and stored in your browser&apos;s local storage;
          nothing about your demo session — balances you type, transfers
          you simulate — leaves your machine or reaches our servers. Rate
          data is fetched by our servers from public sources and served to
          you; no per-user data goes the other way.
        </p>
      </LegalSection>

      <LegalSection title="4. What we don't do">
        <ul>
          <li>No selling or renting of personal data, to anyone, ever.</li>
          <li>
            No third-party analytics, advertising pixels, or cross-site
            tracking. If we add privacy-respecting product analytics later
            (it is on our roadmap), this policy and our cookie stance will
            be updated first.
          </li>
          <li>
            No reading of your workspace financial records except to
            operate the Service, debug with your permission, or as the law
            requires.
          </li>
          <li>No use of your data to train machine-learning models.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Cookies">
        <p>
          Idle sets only strictly-necessary cookies: the session cookies
          our identity provider Clerk needs to keep you signed in and
          protect against request forgery. There are no analytics,
          preference, or advertising cookies — your theme choice, and the
          demo ledger itself, live in local storage on your device and are
          never transmitted. Because every cookie is strictly necessary for
          the Service to function, we do not show a cookie consent banner;
          if we ever add non-essential cookies, consent will ship in the
          same release.
        </p>
      </LegalSection>

      <LegalSection title="6. Who processes data for us">
        <p>
          We share data only with the processors that run the Service:
          Clerk (identity and waitlist), Neon (database hosting), Stripe
          (payments), and Vercel (application hosting and logs). Each
          receives only what its role requires. We disclose data beyond
          this only if the law compels it, and where permitted we will tell
          you first. Market-data requests to FRED and the U.S. Treasury are
          made by our servers on their own behalf and carry no user data.
        </p>
      </LegalSection>

      <LegalSection title="7. Retention and deletion">
        <p>
          Workspace records persist for the life of the workspace — a
          lapsed subscription downgrades the plan but deletes nothing. The
          audit log is append-only by design (plan limits control how far
          back it is <i>visible</i>, not what exists), because that is what
          makes it an audit log. If you ask us to delete your account or
          organization, we will delete or anonymize your personal data
          within a reasonable period, except records we must keep for
          legal, security, or financial-compliance reasons — and we will
          tell you which those are.
        </p>
      </LegalSection>

      <LegalSection title="8. Your rights">
        <p>
          You can access, correct, export, or delete your personal data by
          emailing <a href={`mailto:${SALES_EMAIL}`}>{SALES_EMAIL}</a>.
          Waitlist emails are deleted on request. Depending on where you
          live (e.g. the EU/EEA under GDPR, California under CCPA/CPRA)
          you may have specific statutory rights; the formal mechanics of
          honoring them —{" "}
          <b className="text-foreground">
            legal bases, data-transfer mechanisms, and a designated
            representative — are for counsel to settle before this policy
            leaves draft
          </b>
          . Our intent meanwhile is simple: it&apos;s your data, and you
          can have it or have it gone.
        </p>
      </LegalSection>

      <LegalSection title="9. Security">
        <p>
          Data moves over TLS and is stored with providers that encrypt at
          rest. Access to production data is limited to those who operate
          the Service. Tenancy is structural: every workspace row is scoped
          to its organization in the database schema itself, and role
          limits are enforced server-side. No system is perfectly secure;
          if a breach affects your data, we will notify you as the law
          requires and as fast as we honestly can.
        </p>
      </LegalSection>

      <LegalSection title="10. Children, changes, contact">
        <p>
          Idle is a business tool, not directed at children under 16, and
          we do not knowingly collect their data. Material changes to this
          policy will be announced on this page (and to account holders by
          email) before taking effect. Questions or requests:{" "}
          <a href={`mailto:${SALES_EMAIL}`}>{SALES_EMAIL}</a>. See also our{" "}
          <Link href="/legal/terms">Terms of Service</Link> and{" "}
          <Link href="/disclosures">product disclosures</Link>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
