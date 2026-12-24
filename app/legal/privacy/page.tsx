import type { Metadata } from "next";
import Link from "next/link";
import { LegalSection, LegalShell } from "@/components/legal-shell";
import { CONTACT_EMAIL } from "@/lib/billing";

/**
 * Privacy Policy (the shell renders the fictional-company notice). The rule
 * for this page is enumerative honesty: Idle is fictional, but the site is
 * real, so this lists exactly the data the codebase collects today (cookieless
 * page analytics and hosting logs for everyone; Clerk identity, workspace
 * records, Stripe ids and the audit log for existing accounts) and states
 * plainly what does not exist (sign-ups, ads, sale of data).
 * Adding a collection to the product without updating this page is the
 * privacy version of a false pricing claim — see docs/compliance.md.
 */

export const metadata: Metadata = {
  title: "Privacy Policy · Idle",
  description:
    "What the Idle demo, a portfolio project, collects and what it doesn't. New accounts are closed, and the demo ledger stays in your browser.",
};

export default function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy" updated="2026-12-24">
      <LegalSection title="1. The short version">
        <p>
          Idle is a fictional company, but this website is real and is run by
          its author (&ldquo;I&rdquo;, &ldquo;me&rdquo;). New
          accounts are closed, so the site no longer asks anyone for an email
          address or a card. The demo ledger lives in your browser. The site
          counts visits and page speed without cookies. I don&apos;t sell data, there are no advertising
          trackers, and the only cookies are for sign-in.
        </p>
      </LegalSection>

      <LegalSection title="2. What is collected, and where it lives">
        <ul>
          <li>
            <b className="text-foreground">Visits (Vercel).</b> Vercel Web
            Analytics and Speed Insights record page views, page speed and
            three demo clicks (opening the demo, building a ladder, approving
            a transfer), without cookies. Web Analytics
            receives page addresses without their query strings. Speed
            Insights receives the full address, which for a share link
            includes the balance in it.
          </li>
          <li>
            <b className="text-foreground">Existing accounts (Clerk).</b>{" "}
            Sign-up and the waitlist are closed. For an account created
            before that, the identity provider Clerk holds the email, name,
            and authentication credentials. The site reads profile basics and
            the verified email; passwords and auth secrets stay with Clerk.
          </li>
          <li>
            <b className="text-foreground">Workspace records (Neon Postgres).</b>{" "}
            Organizations, members, invitations (including invitee email
            addresses), and the financial records entered in an existing
            workspace — accounts, journal entries, transfers, T-bill
            positions.
          </li>
          <li>
            <b className="text-foreground">The audit log.</b> Workspace
            actions are recorded append-only: who, what, when, and from
            where — the client IP address and a deliberately coarse
            browser/OS family (e.g. &ldquo;Chrome on macOS&rdquo;). Full
            user-agent strings are never stored. This is a
            record for the organization, not analytics.
          </li>
          <li>
            <b className="text-foreground">Connected bank data (Plaid).</b>{" "}
            Bank connections run in Plaid&apos;s sandbox, which uses made-up
            banks. When an existing workspace connects one, Plaid provides —
            read-only — the institution name,
            account names, masked account numbers, account types, balances,
            and transactions (date, description, amount). Sign-in
            happens inside Plaid&apos;s flow; bank credentials
            never touch Idle. The access token Plaid issues is stored only
            encrypted (AES-256-GCM) and is discarded on disconnect or
            when access is revoked. Idle cannot move money through a
            connected account. Plaid&apos;s own handling is governed by its{" "}
            <a href="https://plaid.com/legal/#end-user-privacy-policy">
              End User Privacy Policy
            </a>
            .
          </li>
          <li>
            <b className="text-foreground">Billing (Stripe).</b> Nothing can
            be bought. For an organization that already had a test-mode
            subscription, the site stores its Stripe customer and
            subscription identifiers and status. It never stores card
            numbers.
          </li>
          <li>
            <b className="text-foreground">Operational logs (Vercel).</b>{" "}
            The hosting provider produces standard server request logs,
            which I use to keep the site running and secure.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="3. The demo ledger stays in your browser">
        <p>
          The Meridian Robotics demo needs no account. Its simulated ledger
          is seeded and stored in your browser&apos;s local storage;
          the balances you type and the transfers you simulate stay on
          your machine. Two exceptions: the click counts described above, which
          carry no amounts, and a share link, which contains the balance you
          chose to share and sends it with the page request when opened. Rate data is
          fetched by the server from public sources.
        </p>
      </LegalSection>

      <LegalSection title="4. What this site doesn't do">
        <ul>
          <li>No selling or renting of personal data, to anyone, ever.</li>
          <li>
            No advertising pixels, cross-site tracking, or visitor profiles.
          </li>
          <li>
            No reading of workspace records except to operate the site,
            debug with your permission, or as the law requires.
          </li>
          <li>No use of your data to train machine-learning models.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Cookies">
        <p>
          Idle sets only strictly-necessary cookies: the session cookies
          the identity provider Clerk needs to keep you signed in and
          protect against request forgery. There are no analytics,
          preference, or advertising cookies — your theme choice, and the
          demo ledger itself, live in local storage on your device and are
          never transmitted. Because every cookie is strictly necessary for
          the site to function, there is no cookie consent banner;
          if I ever add non-essential cookies, consent will ship in the
          same release.
        </p>
      </LegalSection>

      <LegalSection title="6. Who processes data">
        <p>
          Data goes only to the providers that run the site: Clerk
          (identity), Neon (database hosting), Stripe (billing, test mode),
          Plaid (bank data, sandbox), Upstash (request limits), and Vercel
          (hosting, logs and visit counts). Each receives only what its role
          requires. I disclose data beyond this only if the law compels it,
          and where permitted I will tell you first. Market-data requests to
          FRED and the U.S. Treasury are made by the server and carry no user
          data.
        </p>
      </LegalSection>

      <LegalSection title="7. Retention and deletion">
        <p>
          Workspace records persist for the life of the workspace — a
          lapsed subscription downgrades the plan but deletes nothing. The
          audit log is append-only by design (plan limits control how far
          back it is <i>visible</i>, not what exists), because that is what
          makes it an audit log. If you ask me to delete your account or
          organization, I will delete or anonymize your personal data
          within a reasonable period, except records that must be kept for
          legal or security reasons — and I will tell you which those are.
        </p>
      </LegalSection>

      <LegalSection title="8. Your rights">
        <p>
          You can access, correct, export, or delete your personal data by
          emailing <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          Depending on where you live (e.g. the EU/EEA under GDPR,
          California under CCPA/CPRA) you may have specific statutory
          rights. It&apos;s your data, and you can have it or have it gone.
        </p>
      </LegalSection>

      <LegalSection title="9. Security">
        <p>
          Data moves over TLS and is stored with providers that encrypt at
          rest. Access to production data is limited to those who operate
          the Service. Tenancy is structural: every workspace row is scoped
          to its organization in the database schema itself, and role
          limits are enforced server-side. No system is perfectly secure;
          if a breach affects your data, I will notify you as the law
          requires and as fast as I honestly can.
        </p>
      </LegalSection>

      <LegalSection title="10. Children, changes, contact">
        <p>
          This site is not directed at children under 16, and
          I do not knowingly collect their data. Material changes to this
          policy will be announced on this page (and to account holders by
          email) before taking effect. Questions or requests:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. See also the{" "}
          <Link href="/legal/terms">Terms of Service</Link> and{" "}
          <Link href="/disclosures">product disclosures</Link>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
