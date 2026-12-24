/**
 * The one sentence every public surface must carry: Idle is a fictional
 * company. It lives here, once, so the landing page, About, Pricing,
 * Disclosures, the legal pages and the footer cannot drift apart, and
 * `e2e/fiction.spec.ts` checks each of them for it.
 */

import { InfoIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const FICTION_NOTICE =
  "Idle is a made-up company. The rates are real; the money isn't.";

export function FictionNotice({
  children,
  className,
}: {
  /** An optional sentence specific to the page, after the shared notice. */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <aside
      data-testid="fiction-notice"
      className={cn(
        "flex items-start gap-3 rounded-lg border bg-muted/50 px-4 py-3 text-sm",
        className,
      )}
    >
      <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className="text-muted-foreground">
        <span className="text-foreground">{FICTION_NOTICE}</span>
        {children !== undefined && <> {children}</>}
      </p>
    </aside>
  );
}
