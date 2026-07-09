/**
 * Core money type and arithmetic.
 *
 * Every monetary amount is an integer count of the currency's minor unit
 * (cents for USD) held in a `bigint`. Floats never enter: construction is
 * from decimal strings or bigint cents only, and every operation that could
 * produce a fraction takes an explicit rounding mode (half-even by default).
 *
 * See ARCHITECTURE.md §1 — this module owns rounding policy for the codebase.
 */

/** Metadata for a supported currency. */
export interface CurrencyInfo {
  /** ISO 4217 alphabetic code. */
  readonly code: string;
  /** Number of decimal places in the minor unit (2 for USD cents). */
  readonly decimalPlaces: number;
}

/**
 * Supported currencies. USD only for now; adding a currency means adding an
 * entry here and the `CurrencyCode` union picks it up automatically.
 */
export const CURRENCIES = {
  USD: { code: "USD", decimalPlaces: 2 },
} as const satisfies Record<string, CurrencyInfo>;

export type CurrencyCode = keyof typeof CURRENCIES;

/** An exact monetary amount: integer minor units + ISO 4217 currency code. */
export interface Money {
  /** Integer count of minor units (cents for USD). */
  readonly cents: bigint;
  readonly currency: CurrencyCode;
}

/**
 * How to resolve a fractional minor unit produced by division/multiplication.
 *
 * - `half-even` — banker's rounding: ties go to the even neighbor. The
 *   default everywhere in this module; statistically unbiased over many
 *   operations, which is why it is the convention in accounting systems.
 * - `half-up`   — ties round away from zero (schoolbook rounding).
 * - `down`      — truncate toward zero.
 * - `up`        — away from zero.
 * - `floor`     — toward negative infinity.
 * - `ceil`      — toward positive infinity.
 */
export type RoundingMode =
  | "half-even"
  | "half-up"
  | "down"
  | "up"
  | "floor"
  | "ceil";

export const DEFAULT_ROUNDING: RoundingMode = "half-even";

/** Construct a Money from integer minor units. */
export function money(cents: bigint, currency: CurrencyCode = "USD"): Money {
  return Object.freeze({ cents, currency });
}

/**
 * Amount strings: optional minus sign, optional currency symbol, digits with
 * optional comma grouping (groups of three), optional fraction of at most
 * `decimalPlaces` digits. No floats, no exponents, no lone ".".
 */
const AMOUNT_RE = /^(-)?\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/;

/**
 * Parse a decimal amount string into Money. `"1,204,882.10"` → 120488210¢.
 *
 * Accepts an optional leading `-` and `$`, comma grouping, and up to
 * `decimalPlaces` fraction digits ("1.5" means $1.50). Rejects anything that
 * would lose precision (e.g. "1.005" for USD) rather than rounding silently —
 * rounding only ever happens through an explicit `RoundingMode`.
 */
export function moneyFromString(
  input: string,
  currency: CurrencyCode = "USD",
): Money {
  const match = AMOUNT_RE.exec(input.trim());
  if (!match) {
    throw new SyntaxError(`Not a valid monetary amount: ${JSON.stringify(input)}`);
  }
  const [, sign, whole, fraction = ""] = match;
  const { decimalPlaces } = CURRENCIES[currency];
  if (fraction.length > decimalPlaces) {
    throw new SyntaxError(
      `Amount ${JSON.stringify(input)} has more than ${decimalPlaces} decimal places for ${currency}`,
    );
  }
  const digits = whole.replaceAll(",", "") + fraction.padEnd(decimalPlaces, "0");
  const cents = BigInt(digits);
  return money(sign ? -cents : cents, currency);
}

/**
 * Exact decimal string for a Money amount, e.g. -120488210¢ → "-1204882.10".
 * Pure bigint arithmetic; safe beyond Number.MAX_SAFE_INTEGER.
 */
export function toDecimalString(m: Money): string {
  const { decimalPlaces } = CURRENCIES[m.currency];
  const scale = 10n ** BigInt(decimalPlaces);
  const abs = m.cents < 0n ? -m.cents : m.cents;
  const whole = (abs / scale).toString();
  const fraction = (abs % scale).toString().padStart(decimalPlaces, "0");
  return `${m.cents < 0n ? "-" : ""}${whole}.${fraction}`;
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new TypeError(
      `Currency mismatch: ${a.currency} vs ${b.currency}. Convert explicitly before combining.`,
    );
  }
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.cents + b.cents, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.cents - b.cents, a.currency);
}

export function negate(m: Money): Money {
  return money(-m.cents, m.currency);
}

export function abs(m: Money): Money {
  return m.cents < 0n ? negate(m) : m;
}

export function equals(a: Money, b: Money): boolean {
  return a.currency === b.currency && a.cents === b.cents;
}

/** -1, 0, or 1. Throws on currency mismatch — ordering across currencies is undefined. */
export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  if (a.cents < b.cents) return -1;
  if (a.cents > b.cents) return 1;
  return 0;
}

/**
 * Integer division with an explicit rounding mode.
 *
 * `divisor` must be positive; `numerator` may be any sign. This is the single
 * rounding primitive the rest of the module is built on, so every rounding
 * decision in `lib/money` reduces to this function.
 */
export function divideRounded(
  numerator: bigint,
  divisor: bigint,
  mode: RoundingMode = DEFAULT_ROUNDING,
): bigint {
  if (divisor <= 0n) {
    throw new RangeError(`Divisor must be positive, got ${divisor}`);
  }
  const quotient = numerator / divisor; // bigint division truncates toward zero
  const remainder = numerator % divisor; // takes the sign of the numerator
  if (remainder === 0n) return quotient;

  const negative = numerator < 0n;
  const awayFromZero = negative ? quotient - 1n : quotient + 1n;

  switch (mode) {
    case "down":
      return quotient;
    case "up":
      return awayFromZero;
    case "floor":
      return negative ? quotient - 1n : quotient;
    case "ceil":
      return negative ? quotient : quotient + 1n;
    case "half-up":
    case "half-even": {
      const twiceRemainder = 2n * (negative ? -remainder : remainder);
      if (twiceRemainder > divisor) return awayFromZero;
      if (twiceRemainder < divisor) return quotient;
      // Exact tie.
      if (mode === "half-up") return awayFromZero;
      return quotient % 2n === 0n ? quotient : awayFromZero;
    }
  }
}

/** Decimal factor strings for `multiply`: optional sign, digits, optional fraction. */
const FACTOR_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

/**
 * Multiply by an exact decimal factor given as a string, e.g.
 * `multiply($1,000.00, "0.0433")` → $43.30. The factor is parsed as scaled
 * integers, the product is computed exactly in bigint, and only the final
 * reduction to whole cents rounds — under the explicit `mode`.
 */
export function multiply(
  m: Money,
  factor: string,
  mode: RoundingMode = DEFAULT_ROUNDING,
): Money {
  const match = FACTOR_RE.exec(factor.trim());
  if (!match) {
    throw new SyntaxError(`Not a valid decimal factor: ${JSON.stringify(factor)}`);
  }
  const [, sign, whole, fraction = ""] = match;
  const mantissa = BigInt(whole + fraction);
  const product = m.cents * (sign ? -mantissa : mantissa);
  return money(divideRounded(product, 10n ** BigInt(fraction.length), mode), m.currency);
}

/**
 * Split an amount into parts proportional to `weights` without gaining or
 * losing a cent: the parts always sum exactly to the input.
 *
 * Uses the largest-remainder method: each part gets the floor of its exact
 * proportional share, then the leftover cents (always fewer than the number
 * of parts) go one each to the parts that were truncated the most, earliest
 * index first on ties. So `allocate($100.00, [1, 1, 1])` →
 * [$33.34, $33.33, $33.33]. Negative amounts allocate symmetrically:
 * the absolute value is allocated, then every part is negated.
 *
 * Weights must be non-negative safe integers with a positive sum. A
 * zero-weight part always receives exactly $0.00.
 */
export function allocate(m: Money, weights: readonly number[]): Money[] {
  if (weights.length === 0) {
    throw new RangeError("allocate() needs at least one weight");
  }
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new RangeError(`Weights must be non-negative integers, got ${w}`);
    }
  }
  const bigWeights = weights.map(BigInt);
  const totalWeight = bigWeights.reduce((sum, w) => sum + w, 0n);
  if (totalWeight === 0n) {
    throw new RangeError("Weights must not all be zero");
  }

  const negative = m.cents < 0n;
  const total = negative ? -m.cents : m.cents;

  const shares: bigint[] = [];
  const truncated: { index: number; lost: bigint }[] = [];
  let allocated = 0n;
  for (const [index, weight] of bigWeights.entries()) {
    const exact = total * weight;
    const share = exact / totalWeight;
    shares.push(share);
    allocated += share;
    truncated.push({ index, lost: exact % totalWeight });
  }

  // Hand the leftover cents to the parts that lost the largest fraction.
  // Stable sort keeps earlier indexes first on ties.
  truncated.sort((a, b) => (a.lost === b.lost ? 0 : a.lost > b.lost ? -1 : 1));
  let leftover = total - allocated;
  for (const { index } of truncated) {
    if (leftover === 0n) break;
    shares[index] += 1n;
    leftover -= 1n;
  }

  return shares.map((cents) => money(negative ? -cents : cents, m.currency));
}

/** Split into `parts` equal-weight shares; see `allocate` for remainder rules. */
export function split(m: Money, parts: number): Money[] {
  if (!Number.isSafeInteger(parts) || parts < 1) {
    throw new RangeError(`Number of parts must be a positive integer, got ${parts}`);
  }
  return allocate(m, new Array<number>(parts).fill(1));
}
