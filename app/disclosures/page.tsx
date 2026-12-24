import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, ClockIcon } from "lucide-react";
import { LegalSection, LegalShell } from "@/components/legal-shell";
import { CONTACT_EMAIL } from "@/lib/billing";

/**
 * Product status and disclosures — the public rendering of
 * docs/compliance.md: exactly what is real versus simulated versus not offered,
 * and the "not a bank / not FDIC insured / not advice" boundaries. Linked
 * from the site footer so no surface is more than one click from the honest
 * version. When product reality changes, this page changes in the same PR.
 */

export const metadata: Metadata = {
  title: "Product status & disclosures · Idle",
  description:
    "Idle is a fictional company. What in this demo is real, what is simulated, and what it is not: not a bank, not FDIC insured, not investment advice.",
};

function StatusRow({
  live,
  label,
  detail,
}: {
  live: boolean;
  label: string;
  detail: string;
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
      <span>
        <b className="text-foreground">{label}</b> — {detail}
      </span>
    </li>
  );
}

export default function DisclosuresPage() {
  return (
    <LegalShell title="Product status & disclosures" updated="2026-12-24">
      <LegalSection title="What Idle is">
        <p>
          Idle is a <b className="text-foreground">fictional company</b>. This
          website is a portfolio demo: treasury
          software running on a sample company. There is no business behind
          it, and it has no customers. Idle is{" "}
          <b className="text-foreground">
            not a bank, not a broker-dealer, not an investment adviser, and
            not a money transmitter or custodian
          </b>
          . Idle does not hold, move, or invest real money or
          securities for anyone. This page is kept in lockstep with the
          product; the engineering-facing version is a compliance document
          in the source repository (docs/compliance.md), summarized in the{" "}
          <Link href="/docs#compliance">docs</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Built and working">
        <ul className="!list-none !pl-0 !gap-2">
          <StatusRow
            live
            label="The interactive demo"
            detail="the full product on Meridian Robotics, a sample company with a simulated ledger stored in your browser, priced from real public rates. Its transfers, settlements, and T-bill purchases are simulations; the “bank connection” is simulated and labeled as such."
          />
          <StatusRow
            live
            label="Real market data"
            detail="SOFR and the effective fed funds rate from FRED; T-bill auction results and the daily yield curve from the U.S. Treasury — each figure with its own “as of” date, degrading to a labeled snapshot if an upstream is down."
          />
          <StatusRow
            live
            label="Yield-lost analytics"
            detail="generic math: what a balance you type would earn at published rates. Information, not a recommendation."
          />
          <StatusRow
            live
            label="Workspaces"
            detail="organizations with roles and an append-only audit log, for accounts that already exist. New accounts, invitations and purchases are closed. The billing code runs in Stripe's test mode."
          />
          <StatusRow
            live
            label="Read-only bank connections"
            detail="via Plaid: balances and transactions only — no money movement, and none possible. Access tokens are encrypted at rest and revoking access at your bank cuts Idle off. Runs only against Plaid's sandbox, which uses made-up banks, and says so in-product."
          />
        </ul>
      </LegalSection>

      <LegalSection title="Not offered — and why">
        <ul className="!list-none !pl-0 !gap-2">
          <StatusRow
            live={false}
            label="Moving money"
            detail="needs a bank partner or money-transmitter licensing. Idle has neither, so every transfer here is simulated."
          />
          <StatusRow
            live={false}
            label="Buying T-bills"
            detail="needs a broker-dealer. Every purchase here is simulated, and the ladder tool is planning math."
          />
          <StatusRow
            live={false}
            label="Personalized investment advice"
            detail="would require investment-adviser registration. Idle doesn't offer it, and its analytics must not be read as it."
          />
        </ul>
      </LegalSection>

      <LegalSection title="Disclosures">
        <ul>
          <li>
            <b className="text-foreground">Not FDIC insured.</b> Idle is not
            a bank and holds no deposits, so nothing at Idle is FDIC
            insured. Treasury securities are backed by the U.S. government
            but are not bank deposits, are not FDIC insured, and can lose
            value if sold before maturity.
          </li>
          <li>
            <b className="text-foreground">Not SIPC protected.</b> No
            brokerage relationship exists, so no SIPC coverage exists.
          </li>
          <li>
            <b className="text-foreground">Not advice.</b> Nothing on this
            site is investment, legal, tax, or accounting advice. Figures
            are educational calculations on public data; your decisions are
            your own.
          </li>
          <li>
            <b className="text-foreground">Market data is third-party public
            data</b>{" "}
            and may be delayed or incomplete; each figure shows its own
            &ldquo;as of&rdquo; date and source status.
          </li>
          <li>
            <b className="text-foreground">No affiliation or endorsement.</b>{" "}
            Idle is not affiliated with, or endorsed by, the Federal Reserve
            Bank of St. Louis (FRED), the U.S. Department of the Treasury,
            or any institution named in the product.
          </li>
          <li>
            <b className="text-foreground">No offer of yield.</b> Idle
            quantifies what idle cash forgoes at published rates; it does
            not pay, offer, or guarantee any return.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="How we keep this honest">
        <p>
          Three rules bind every public page: it says Idle is fictional,
          features are described as working only when the code does them
          (the <Link href="/pricing">pricing page</Link> marks the ones that
          are <i>not built</i>), and anything simulated is labeled as
          simulated. How it all works is laid out in the{" "}
          <Link href="/docs">docs</Link>. Questions:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. See also the{" "}
          <Link href="/legal/terms">Terms of Service</Link> and{" "}
          <Link href="/legal/privacy">Privacy Policy</Link>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
