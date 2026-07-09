/**
 * All monetary amounts in Idle are integer cents represented as `bigint`.
 * Formatting is done with pure bigint arithmetic — amounts are never
 * converted to `number`, so values beyond Number.MAX_SAFE_INTEGER stay exact.
 */

const CENTS_PER_DOLLAR = 100n;

export function formatCents(cents: bigint): string {
  const sign = cents < 0n ? "-" : "";
  const abs = cents < 0n ? -cents : cents;
  const dollars = (abs / CENTS_PER_DOLLAR).toLocaleString("en-US");
  const fraction = (abs % CENTS_PER_DOLLAR).toString().padStart(2, "0");
  return `${sign}$${dollars}.${fraction}`;
}
