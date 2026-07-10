import { formatMoney, formatMoneyCompact, money } from "@/lib/money";
import { cn } from "@/lib/utils";

export interface MoneyTextProps {
  /** Integer cents; sign carries direction. */
  cents: bigint;
  /** Compact display for dashboards: $1.2M instead of $1,204,882.10. */
  compact?: boolean;
  /**
   * Money-direction mode: prefixes an explicit +/− and colors the amount with
   * the semantic gain/loss tokens. Off by default — plain amounts stay in the
   * regular ink, per the "green/red only for direction" rule.
   */
  signed?: boolean;
  className?: string;
}

/**
 * The one way an amount of money becomes text. Tabular numerals are inherited
 * from the body; exact bigint formatting comes from lib/money, so nothing
 * here ever rounds through a float.
 */
export function MoneyText({ cents, compact, signed, className }: MoneyTextProps) {
  const m = money(cents);
  const formatted = compact ? formatMoneyCompact(m) : formatMoney(m);
  const display = signed && cents > 0n ? `+${formatted}` : formatted;
  return (
    <span
      className={cn(
        signed && cents > 0n && "text-positive",
        signed && cents < 0n && "text-negative",
        className,
      )}
    >
      {display}
    </span>
  );
}
