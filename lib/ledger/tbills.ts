/**
 * T-bill positions — where live rate data layers onto the simulation.
 *
 * A purchase captures the discount rate from the most recent real auction
 * (via the rates bundle) and prices the bill off it on the bank-discount
 * basis (actual/360, the money-market convention):
 *
 *     price = face − face × (rate/100) × termDays/360
 *
 * The position then accretes from price back to face along the same
 * convention, so `tbillValueOn` equals the purchase price on the purchase
 * date and exactly the face value at maturity, with every intermediate value
 * derived from the live rate — nothing is interpolated or stored.
 */

import { accrueSimpleInterest, money, subtract } from "@/lib/money";
import type { BillTerm } from "@/lib/rates/types";
import { addDays, daysBetween } from "./calendar";
import type { TBillPosition } from "./types";

/** Nominal days to maturity per term (Treasury bills are 4–52 weeks). */
export const TERM_DAYS: Record<BillTerm, number> = {
  "4-week": 28,
  "8-week": 56,
  "13-week": 91,
  "17-week": 119,
  "26-week": 182,
  "52-week": 364,
};

/** The slice of a live auction a purchase captures. */
export interface TBillQuote {
  readonly term: BillTerm;
  readonly cusip: string;
  /** High discount rate (bank discount basis), decimal percent string. */
  readonly highRate: string;
  /** Investment rate (coupon-equivalent yield), decimal percent string. */
  readonly investmentRate: string;
}

export interface TBillPurchaseInput {
  readonly id: string;
  readonly faceValueCents: bigint;
  /** ISO date the position is bought and starts accruing. */
  readonly purchaseDate: string;
  readonly quote: TBillQuote;
}

/** Discount (in cents) a bill carries `days` before maturity. */
function discountFor(
  faceValueCents: bigint,
  discountRate: string,
  days: number,
): bigint {
  return accrueSimpleInterest(money(faceValueCents), discountRate, days, 360).cents;
}

/**
 * Open a position at the price implied by the quote's discount rate.
 * Maturity is `purchaseDate` + the term's nominal days.
 */
export function purchaseTBill(input: TBillPurchaseInput): TBillPosition {
  if (input.faceValueCents <= 0n) {
    throw new RangeError(
      `T-bill face value must be positive, got ${input.faceValueCents} cents`,
    );
  }
  const termDays = TERM_DAYS[input.quote.term];
  const discount = discountFor(input.faceValueCents, input.quote.highRate, termDays);
  const purchasePriceCents = subtract(money(input.faceValueCents), money(discount)).cents;
  if (purchasePriceCents <= 0n) {
    throw new RangeError(
      `Discount rate ${input.quote.highRate}% over ${termDays} days consumes the entire face value`,
    );
  }
  return Object.freeze({
    id: input.id,
    cusip: input.quote.cusip,
    term: input.quote.term,
    faceValueCents: input.faceValueCents,
    purchasePriceCents,
    purchaseDate: input.purchaseDate,
    maturityDate: addDays(input.purchaseDate, termDays),
    discountRate: input.quote.highRate,
    investmentRate: input.quote.investmentRate,
    status: "open",
  });
}

/**
 * Accrued value of the position on `asOfDate`, integer cents: face value
 * minus the remaining discount at the purchase-time rate. Clamped to the
 * purchase price before the purchase date and to face after maturity.
 */
export function tbillValueOn(position: TBillPosition, asOfDate: string): bigint {
  const remainingDays = daysBetween(asOfDate, position.maturityDate);
  const termDays = daysBetween(position.purchaseDate, position.maturityDate);
  if (remainingDays >= termDays) return position.purchasePriceCents;
  if (remainingDays <= 0) return position.faceValueCents;
  return (
    position.faceValueCents -
    discountFor(position.faceValueCents, position.discountRate, remainingDays)
  );
}

/** Interest a position earns over its full term, integer cents. */
export function tbillInterest(position: TBillPosition): bigint {
  return position.faceValueCents - position.purchasePriceCents;
}
