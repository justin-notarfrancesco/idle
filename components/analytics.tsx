"use client";

/**
 * Privacy-respecting product analytics (ADR-14) on Vercel Web Analytics —
 * cookieless, no cross-site identifier, nothing stored on the visitor's
 * machine. Two jobs:
 *
 * 1. `SiteAnalytics` wraps the `<Analytics>` beacon with a `beforeSend`
 *    that strips every query string. URL params here can carry user input —
 *    `/share?…` encodes a visitor's own cash number, the activity view
 *    encodes filters — and none of it belongs in an analytics store.
 *    Pathnames alone answer every traffic question we have.
 *
 * 2. `trackFunnelEvent` names the handful of custom events behind the two
 *    numbers the company actually watches (docs/pitch.md's traction
 *    metrics): demo engagement (opened → ladder built → transfer approved)
 *    and waitlist conversion (CTA click → /waitlist pageview → Clerk's
 *    signup count). The event union is closed on purpose — adding an event
 *    is an edit here, where the no-PII rule is written down. Event
 *    properties must never include user input, ids, or amounts.
 */

import { track } from "@vercel/analytics";
import { Analytics } from "@vercel/analytics/next";

export type FunnelEvent =
  /** A landing-page visitor chose the demo door. */
  | "demo_opened"
  /** Any "join the waitlist" CTA, with which surface carried it. */
  | "waitlist_cta_clicked"
  /** Built a T-bill ladder in the demo — the core engagement moment. */
  | "demo_ladder_built"
  /** Approved a demo transfer — completed the maker-checker loop. */
  | "demo_transfer_approved";

export function trackFunnelEvent(
  event: FunnelEvent,
  properties?: { location?: "landing" | "footer" | "demo_badge"; rungs?: number },
): void {
  track(event, properties);
}

function stripQuery(url: string): string {
  const parsed = new URL(url);
  return parsed.origin + parsed.pathname;
}

export function SiteAnalytics() {
  return <Analytics beforeSend={(event) => ({ ...event, url: stripQuery(event.url) })} />;
}
