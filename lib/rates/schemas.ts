/**
 * Zod schemas for upstream responses and the snapshot file.
 *
 * This module is the decimal.js boundary from ARCHITECTURE.md §1: every rate
 * that enters the app passes through `normalizeRate` here (or in the clients)
 * and travels on as a plain decimal percent string.
 */

import Decimal from "decimal.js";
import { z } from "zod";
import { BILL_TERMS } from "./types";

/**
 * Local Decimal configuration so we never mutate the shared decimal.js
 * global (same convention as lib/money/yield.ts).
 */
const Dec = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });

const DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;

/**
 * Validate an upstream rate string and normalize its representation
 * (`"3.635000"` → `"3.635"`). Throws `SyntaxError` on anything that is not a
 * plain decimal number — upstream sentinel values like FRED's `"."` or
 * FiscalData's literal `"null"` must be handled *before* this point.
 */
export function normalizeRate(raw: string): string {
  const trimmed = raw.trim();
  if (!DECIMAL_RE.test(trimmed)) {
    throw new SyntaxError(`Rate must be a decimal string, got ${JSON.stringify(raw)}`);
  }
  return new Dec(trimmed).toFixed();
}

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

/** A rate that has already been normalized (snapshot file, bundle payloads). */
export const rateStringSchema = z
  .string()
  .regex(DECIMAL_RE, "expected a decimal percent string");

// --------------------------------------------------------------------- FRED

/**
 * One row of FRED's `series/observations` response. `value` is a decimal
 * string, or the literal `"."` when the observation is missing (weekends,
 * holidays) — callers must check for it explicitly.
 */
export const fredObservationSchema = z.object({
  date: isoDateSchema,
  value: z.string(),
});

export const fredObservationsResponseSchema = z.object({
  observations: z.array(fredObservationSchema),
});

export type FredObservation = z.infer<typeof fredObservationSchema>;

// ---------------------------------------------------- Treasury FiscalData

/**
 * One row of FiscalData's `auctions_query`. Announced-but-unresulted auctions
 * carry the literal string `"null"` in the rate fields, so everything is
 * modeled as a string and interpreted downstream.
 */
export const fiscalAuctionRowSchema = z.object({
  cusip: z.string(),
  security_type: z.string(),
  security_term: z.string(),
  auction_date: isoDateSchema,
  issue_date: isoDateSchema,
  maturity_date: isoDateSchema,
  high_discnt_rate: z.string(),
  high_investment_rate: z.string(),
});

export const fiscalAuctionsResponseSchema = z.object({
  data: z.array(fiscalAuctionRowSchema),
});

export type FiscalAuctionRow = z.infer<typeof fiscalAuctionRowSchema>;

// ------------------------------------------------ TreasuryDirect (TA_WS)

/**
 * One bill from TreasuryDirect's `securities/auctioned`. Its field names
 * differ from FiscalData's: `competitiveAuctionCloseDate` is the auction date
 * and `highRate` is the high discount rate (when `competitiveBidExpression`
 * is `"Rate"`). Empty string means "no value yet"; dates carry a midnight time.
 */
export const treasuryDirectRowSchema = z.object({
  cusip: z.string(),
  type: z.string(),
  securityTerm: z.string(),
  cashManagementBill: z.string(),
  competitiveBidExpression: z.string(),
  competitiveAuctionCloseDate: z.string().nullable(),
  issueDate: z.string().nullable(),
  maturityDate: z.string().nullable(),
  highRate: z.string().nullable(),
  investmentRate: z.string().nullable(),
});

export const treasuryDirectResponseSchema = z.array(treasuryDirectRowSchema);

// ------------------------------------------------------- Bundle / snapshot

export const rateObservationSchema = z.object({
  value: rateStringSchema,
  asOf: isoDateSchema,
});

export const billAuctionSchema = z.object({
  term: z.enum(BILL_TERMS),
  cusip: z.string(),
  asOf: isoDateSchema,
  issueDate: isoDateSchema,
  maturityDate: isoDateSchema,
  highRate: rateStringSchema,
  investmentRate: rateStringSchema,
});

export const yieldCurveSchema = z.object({
  asOf: isoDateSchema,
  points: z
    .array(z.object({ maturity: z.string(), rate: rateStringSchema }))
    .min(1),
});

/** A sparkline needs at least two points to draw a line. */
const rateHistorySeriesSchema = z.array(rateObservationSchema).min(2);

export const rateHistorySchema = z.object({
  sofr: rateHistorySeriesSchema,
  effectiveFedFunds: rateHistorySeriesSchema,
  threeMonth: rateHistorySeriesSchema,
  sixMonth: rateHistorySeriesSchema,
});

export const ratesDataSchema = z.object({
  policy: z.object({
    sofr: rateObservationSchema,
    effectiveFedFunds: rateObservationSchema,
  }),
  bills: z.object({
    threeMonth: rateObservationSchema,
    sixMonth: rateObservationSchema,
  }),
  mortgage30Year: rateObservationSchema,
  auctions: z.array(billAuctionSchema).min(1),
  yieldCurve: yieldCurveSchema,
  history: rateHistorySchema,
});

/** snapshot.json: real captured rate data plus when it was captured. */
export const snapshotSchema = ratesDataSchema.extend({
  capturedAt: z.iso.datetime(),
});
