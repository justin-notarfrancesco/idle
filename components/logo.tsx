import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * The Idle brand mark — two staggered bars ("idle capital, at rest"), matching
 * the app icon / favicon. Renders in `currentColor` so it stays monochrome with
 * the wordmark and adapts to light/dark automatically. Decorative by default
 * (it's always paired with the "idle" wordmark, which carries the label).
 */
export function LogoMark({ className, ...props }: ComponentProps<"svg">) {
  return (
    <svg
      viewBox="0 0 214 477"
      fill="currentColor"
      aria-hidden="true"
      className={cn("h-[1.1em] w-auto", className)}
      {...props}
    >
      <rect x="0" y="129" width="97" height="348" rx="48.5" />
      <rect x="117" y="0" width="97" height="349" rx="48.5" />
    </svg>
  );
}
