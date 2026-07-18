"use client";

/**
 * A `next/link` that also reports a funnel event on click — the client-side
 * shim that lets server-rendered surfaces (landing page, footer) instrument
 * their CTAs without becoming client components themselves. Navigation is
 * untouched: the beacon is fire-and-forget, never awaited, never blocking.
 */

import Link from "next/link";
import type { ComponentProps } from "react";
import { trackFunnelEvent, type FunnelEvent } from "./analytics";

type TrackedLinkProps = ComponentProps<typeof Link> & {
  event: FunnelEvent;
  eventLocation?: "landing" | "footer" | "demo_badge";
};

export function TrackedLink({ event, eventLocation, onClick, ...props }: TrackedLinkProps) {
  return (
    <Link
      {...props}
      onClick={(clickEvent) => {
        trackFunnelEvent(event, eventLocation === undefined ? undefined : { location: eventLocation });
        onClick?.(clickEvent);
      }}
    />
  );
}
