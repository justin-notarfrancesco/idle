/**
 * Pure analytics over connected-bank data — client-safe, environment-free.
 *
 * This module is the bridge from Plaid's shapes to the opportunity-cost
 * engine (`lib/analysis`): it decides which accounts count as idle cash,
 * converts Plaid's decimal-dollar amounts to integer cents exactly, and
 * reconstructs the daily balance series the yield-lost math folds.
 *
 * ## Assumptions (the bank-data counterparts of lib/analysis's list)
 *
 * 1. **"Idle cash" is depository checking, savings, and cash-management
 *    balances.** Money-market and CD balances are excluded — that cash is
 *    already earning, not idle. Credit, loan, and investment accounts never
 *    count.
 * 2. **The series is reconstructed backward from the latest snapshot.** The
 *    bank's current balance (as of the last sync) minus the posted
 *    transactions after a given day yields that day's closing balance.
 *    Pending transactions are ignored on both sides: the bank's `current`
 *    balance reflects posted activity only.
 * 3. **The series exists only where transactions do.** Within the synced
 *    window a day without transactions means the balance didn't move; days
 *    before the earliest synced transaction aren't reconstructed at all and
 *    contribute zero to windowed sums (lib/analysis assumption 6) — we don't
 *    invent balances we can't see, which rounds the figure down.
 * 4. **A negative reconstructed balance counts as zero idle cash** — an
 *    overdrawn account forgoes no yield.
 */

import {
  CHECKING_APY_PCT,
  monthToDateWindow,
  thirteenWeekBillYield,
  trailingYearWindow,
  yieldLost,
  type BillYield,
  type DailyBalance,
  type OpportunityRates,
} from "@/lib/analysis";
import { addDays, easternDate, easternInstant } from "@/lib/ledger/calendar";
import { divideRounded } from "@/lib/money";
import type { BillAuction } from "@/lib/rates/types";

// ---------------------------------------------------------------------------
// Exact cents from Plaid amounts

/**
 * Plaid reports money as decimal dollars in a JSON number (e.g. `1203.42`).
 * For USD these carry at most two fraction digits, so `toFixed(2)` recovers
 * the exact decimal before any float arithmetic can happen; the string is
 * then parsed digit-by-digit into bigint cents. Throws on non-finite input.
 */
export function centsFromPlaidAmount(amount: number): bigint {
  if (!Number.isFinite(amount)) {
    throw new RangeError(`Plaid amount must be finite, got ${amount}`);
  }
  const text = amount.toFixed(2); // "-1203.42"
  const negative = text.startsWith("-");
  const [whole, fraction] = (negative ? text.slice(1) : text).split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction);
  return negative ? -cents : cents;
}

// ---------------------------------------------------------------------------
// Which accounts are idle cash

/** Plaid subtypes of depository accounts that count as idle (assumption 1). */
const IDLE_SUBTYPES: readonly string[] = ["checking", "savings", "cash management"];

export function isIdleCashAccount(type: string, subtype: string | null): boolean {
  if (type !== "depository") return false;
  // An unknown depository subtype counts — plain bank cash is the default.
  return subtype === null || IDLE_SUBTYPES.includes(subtype);
}

// ---------------------------------------------------------------------------
// Daily balance reconstruction

/** One connected account's latest observed balance. */
export interface AccountSnapshot {
  readonly accountId: string;
  /** The bank's posted balance, integer cents. */
  readonly currentCents: bigint;
  /** ISO `YYYY-MM-DD` (ET) the balance was observed. */
  readonly asOfDate: string;
}

/** One posted transaction, Plaid sign convention (positive = outflow). */
export interface BankTransaction {
  readonly accountId: string;
  /** ISO `YYYY-MM-DD` posting date. */
  readonly date: string;
  readonly amountCents: bigint;
  readonly pending: boolean;
}

/**
 * End-of-day idle-cash balances, summed across `accounts`, dense from the
 * earliest posted transaction date (or the earliest snapshot date, if no
 * transactions) through `through`.
 *
 * Reconstruction (assumption 2): an account's closing balance on day `d` is
 * its snapshot balance plus every posted outflow dated after `d` (outflows
 * are positive in Plaid's convention, so adding them walks the balance
 * backward in time). Days after the snapshot date carry the snapshot
 * forward. Negative daily totals clamp to zero (assumption 4).
 */
export function dailyIdleCashSeries(
  accounts: readonly AccountSnapshot[],
  transactions: readonly BankTransaction[],
  through: string,
): DailyBalance[] {
  if (accounts.length === 0) return [];

  const posted = transactions.filter((t) => !t.pending);
  const outflowByAccountDate = new Map<string, Map<string, bigint>>();
  for (const t of posted) {
    let byDate = outflowByAccountDate.get(t.accountId);
    if (byDate === undefined) {
      byDate = new Map();
      outflowByAccountDate.set(t.accountId, byDate);
    }
    byDate.set(t.date, (byDate.get(t.date) ?? 0n) + t.amountCents);
  }

  let first: string | null = null;
  for (const t of posted) if (first === null || t.date < first) first = t.date;
  for (const a of accounts) if (first === null || a.asOfDate < first) first = a.asOfDate;
  if (first === null || first > through) return [];

  // Sum accounts into one series: for each account, walk backward from its
  // snapshot to `first`, then read the walk forward.
  const totalByDate = new Map<string, bigint>();
  for (const account of accounts) {
    const byDate = outflowByAccountDate.get(account.accountId) ?? new Map<string, bigint>();
    let running = account.currentCents;
    const closes = new Map<string, bigint>();
    closes.set(account.asOfDate, running);
    for (let d = account.asOfDate; d > first; d = addDays(d, -1)) {
      // Undo day d's activity to get the previous day's close.
      running += byDate.get(d) ?? 0n;
      closes.set(addDays(d, -1), running);
    }
    for (let d = first; d <= through; d = addDays(d, 1)) {
      // Days after the snapshot carry it forward (assumption 2).
      const close = d >= account.asOfDate ? account.currentCents : closes.get(d) ?? 0n;
      totalByDate.set(d, (totalByDate.get(d) ?? 0n) + close);
    }
  }

  const series: DailyBalance[] = [];
  for (let d = first; d <= through; d = addDays(d, 1)) {
    const cents = totalByDate.get(d) ?? 0n;
    series.push({ date: d, cents: cents < 0n ? 0n : cents });
  }
  return series;
}

// ---------------------------------------------------------------------------
// Burn from bank transactions

/**
 * Gross monthly outflow across the connected accounts: every posted debit in
 * the trailing 90 days (ending `asOf`, inclusive), divided by 3 — the
 * bank-data twin of `monthlyBurnCents` in lib/analysis. Gross because the
 * ladder guardrail protects the ability to pay obligations if inflows stop.
 * Transfers between two connected accounts inflate this slightly; the
 * guardrail rounds toward caution, so that is the right direction to err.
 */
export function monthlyBankBurnCents(
  transactions: readonly BankTransaction[],
  asOf: string,
): bigint {
  const from = addDays(asOf, -89);
  let outflow = 0n;
  for (const t of transactions) {
    if (t.pending || t.date < from || t.date > asOf) continue;
    if (t.amountCents > 0n) outflow += t.amountCents;
  }
  return divideRounded(outflow, 3n);
}

// ---------------------------------------------------------------------------
// The whole picture, assembled

/** The structural slice of a connected account this module needs. */
export interface ConnectedAccountLike {
  readonly id: string;
  readonly type: string;
  readonly subtype: string | null;
  readonly currentCents: bigint | null;
  /** ISO instant of the last balance observation, or null before one. */
  readonly balanceAsOf: string | null;
}

export interface ConnectedItemLike {
  readonly status: "active" | "login_required" | "revoked";
  readonly accounts: readonly ConnectedAccountLike[];
}

/** Everything the yield-lost counter needs, precomputed server-side. */
export interface IdleCashYieldLost {
  /** Yield lost over this month's full days through yesterday ET. */
  readonly mtdBaseCents: bigint;
  /** Yield lost over the trailing year's full days through yesterday ET. */
  readonly trailingYearBaseCents: bigint;
  /** Today's reconstructed idle balance — what the live accrual runs on. */
  readonly balanceCents: bigint;
  /** Epoch ms of ET midnight today — the live accrual's anchor. */
  readonly dayStartMs: number;
  readonly rates: OpportunityRates;
  readonly bill: BillYield;
}

export interface IdleCashInsights {
  /** Idle-classified account ids on non-revoked items (assumption 1). */
  readonly idleAccountIds: readonly string[];
  /** Sum of the latest observed idle balances, floored at zero. */
  readonly idleCashCents: bigint;
  /** Gross monthly outflow across the idle accounts. */
  readonly burnCents: bigint;
  readonly todayET: string;
  /** Null until at least one idle account has an observed balance. */
  readonly lost: IdleCashYieldLost | null;
}

/**
 * Assemble the idle-cash picture the workspace shows: which connected
 * accounts count, what they hold, what that forgoes. Pure — items and
 * transactions come from the caller (`getBankDataForOrg`), auctions from the
 * rates bundle, and `now` is injectable for tests.
 */
export function idleCashInsights(
  items: readonly ConnectedItemLike[],
  transactions: readonly BankTransaction[],
  auctions: readonly BillAuction[],
  now: Date = new Date(),
): IdleCashInsights {
  const todayET = easternDate(now);
  const idleAccounts = items
    .filter((item) => item.status !== "revoked")
    .flatMap((item) => item.accounts)
    .filter((account) => isIdleCashAccount(account.type, account.subtype));
  const idleAccountIds = idleAccounts.map((account) => account.id);

  const snapshots: AccountSnapshot[] = idleAccounts
    .filter((a) => a.currentCents !== null && a.balanceAsOf !== null)
    .map((a) => ({
      accountId: a.id,
      currentCents: a.currentCents as bigint,
      asOfDate: easternDate(new Date(a.balanceAsOf as string)),
    }));
  const idleTransactions = transactions.filter((t) =>
    idleAccountIds.includes(t.accountId),
  );

  const total = snapshots.reduce((sum, s) => sum + s.currentCents, 0n);
  const idleCashCents = total < 0n ? 0n : total;
  const burnCents = monthlyBankBurnCents(idleTransactions, todayET);

  if (snapshots.length === 0) {
    return { idleAccountIds, idleCashCents, burnCents, todayET, lost: null };
  }

  const series = dailyIdleCashSeries(snapshots, idleTransactions, todayET);
  const bill = thirteenWeekBillYield(auctions);
  const rates: OpportunityRates = {
    billYieldPct: bill.beyPct,
    checkingYieldPct: CHECKING_APY_PCT,
  };
  // Full days through yesterday fold once here; the counter accrues today
  // live on top — the same split as the demo dashboard.
  const yesterday = addDays(todayET, -1);
  const throughYesterday = (window: { from: string; to: string }) =>
    yieldLost(series, rates, { from: window.from, to: yesterday });
  return {
    idleAccountIds,
    idleCashCents,
    burnCents,
    todayET,
    lost: {
      mtdBaseCents: throughYesterday(monthToDateWindow(todayET)).lostCents,
      trailingYearBaseCents: throughYesterday(trailingYearWindow(todayET)).lostCents,
      balanceCents: series.at(-1)?.cents ?? idleCashCents,
      dayStartMs: easternInstant(todayET, "00:00").getTime(),
      rates,
      bill,
    },
  };
}

/** The bank surface's popover copy (`YieldLostCounter` assumption bullets). */
export const BANK_ASSUMPTION_NOTES: readonly string[] = [
  "Simple interest, actual/365, no compounding — this slightly understates the true cost.",
  "Only connected checking, savings, and cash-management balances count as idle; money-market and CD balances are excluded — that cash is already earning.",
  "Past days are reconstructed from posted transactions; today accrues live from midnight ET on the latest synced balance.",
  "Days before your synced transaction history count as zero.",
];

/** What the idle balance is on the bank surface, for the popover. */
export const BANK_IDLE_LABEL = "Connected checking & savings";

