/**
 * All monetary amounts in Idle are integer cents represented as `bigint`.
 * Formatting is done without ever converting to `number`: amounts are turned
 * into exact decimal strings and handed to Intl.NumberFormat, which formats
 * decimal strings with arbitrary precision (ECMA-402 §15.5.3), so values
 * beyond Number.MAX_SAFE_INTEGER stay exact.
 */

import { type Money, toDecimalString } from "./money";

const CENTS_PER_DOLLAR = 100n;

export function formatCents(cents: bigint): string {
  const sign = cents < 0n ? "-" : "";
  const abs = cents < 0n ? -cents : cents;
  const dollars = (abs / CENTS_PER_DOLLAR).toLocaleString("en-US");
  const fraction = (abs % CENTS_PER_DOLLAR).toString().padStart(2, "0");
  return `${sign}$${dollars}.${fraction}`;
}

export interface FormatMoneyOptions {
  /** BCP 47 locale tag. Defaults to "en-US". */
  readonly locale?: string;
  /**
   * How to render negative amounts:
   * - `"sign"` (default) — leading minus per the locale, e.g. `-$1,234.56`
   * - `"accounting"` — parentheses, e.g. `($1,234.56)`
   */
  readonly negative?: "sign" | "accounting";
}

/**
 * Intl.NumberFormat#format has accepted exact decimal strings since ES2020
 * (the StringNumericLiteral path), but the bundled TS lib still types it as
 * number | bigint only. This narrow cast keeps the exactness guarantee
 * visible in one place instead of sprinkling `as` at call sites.
 */
function formatExact(nf: Intl.NumberFormat, decimal: string): string {
  return (nf as { format(value: string): string }).format(decimal);
}

/**
 * Locale-aware currency display, e.g. `$1,204,882.10`, `(£99.50)`.
 * Exact for any magnitude — the amount is never converted to a float.
 */
export function formatMoney(m: Money, options: FormatMoneyOptions = {}): string {
  const { locale = "en-US", negative = "sign" } = options;
  const nf = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: m.currency,
    currencySign: negative === "accounting" ? "accounting" : "standard",
  });
  return formatExact(nf, toDecimalString(m));
}

/**
 * Compact display for dashboards: `$14.2M`, `$982.4K`, `-$1.1B`.
 *
 * Amounts under $1,000 in absolute value keep full cents (compacting "$482.10"
 * to "$482.1" would just look like a typo). At $1,000 and above the amount is
 * shown with at most one fraction digit and a K/M/B/T suffix, rounded
 * half-even to match the module-wide rounding default.
 */
export function formatMoneyCompact(
  m: Money,
  options: Pick<FormatMoneyOptions, "locale"> = {},
): string {
  const { locale = "en-US" } = options;
  const abs = m.cents < 0n ? -m.cents : m.cents;
  if (abs < 1000n * CENTS_PER_DOLLAR) {
    return formatMoney(m, { locale });
  }
  const nf = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: m.currency,
    notation: "compact",
    compactDisplay: "short",
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
    roundingMode: "halfEven",
  });
  return formatExact(nf, toDecimalString(m));
}
