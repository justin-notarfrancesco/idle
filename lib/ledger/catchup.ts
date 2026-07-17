/**
 * Catch-up generator for returning demo visitors.
 *
 * The seed writes ~6 months of history ending on the day of the first visit
 * and is never regenerated — reseeding would rewrite history and discard the
 * user's own transfers. So on every later visit the journal simply stopped
 * at the seed date and the dashboard read increasingly idle. This module
 * fills that gap: given the existing journal and the window of missed days,
 * it extends the books with the same recurring activity the seed produces —
 * bi-weekly payroll on the cadence already in the journal, monthly vendor
 * payments, growing pilot revenue, and month-end money-market dividends.
 * One-shot narrative events (equity tranches, T-bill ladder rungs, the
 * pending sweep) are not repeated, and settlements/maturities that came due
 * while away stay the demo clock's job (`advanceClock`).
 *
 * Everything is a pure function of `(rates, entries, seedNumber, window)`,
 * so a given catch-up is deterministic and the store can apply it
 * all-or-nothing. Growth continues the seed's formulas: the month and
 * payroll-cycle indexes are derived from the journal itself, so a ledger
 * caught up across three visits has the same shape as one caught up in one.
 *
 * Where the seed *throws* on an overdraw (a tuning bug), catch-up must not —
 * it runs unattended during hydration over windows of arbitrary length.
 * Instead, an operating outflow that would overdraw first pulls a liquidity
 * sweep from the money market (in $250k steps, the way a treasury team would
 * actually top up checking), and is skipped entirely once both accounts are
 * exhausted. Internal balances therefore never go negative by construction.
 */

import {
  accrueSimpleInterest,
  isBusinessDay,
  money,
  previousBusinessDay,
} from "@/lib/money";
import { ACCOUNTS, deriveBalances } from "./accounts";
import { journalAudit } from "./audit";
import { addDays, dayOfWeek, daysBetween, easternInstant } from "./calendar";
import { journalEntry } from "./journal";
import {
  CONTROLLER,
  CUSTOMERS,
  SYSTEM,
  adjustForward,
  dollars,
  jitter,
  monthIndex,
  mulberry32,
  type SeedRates,
} from "./seed";
import type {
  AccountId,
  AuditEventInput,
  JournalEntry,
  LineDirection,
} from "./types";

export interface CatchUpInput {
  /** The journal as it stands — cadences and balances are derived from it. */
  readonly entries: readonly JournalEntry[];
  readonly seedNumber: number;
  /** Last simulated day already covered; generation starts the next day. */
  readonly from: string;
  /** Inclusive end of the window, normally "today" on an ET wall clock. */
  readonly to: string;
}

export interface CatchUpData {
  readonly entries: readonly JournalEntry[];
  readonly auditInputs: readonly AuditEventInput[];
}

/**
 * lib/money's Fed calendar is hardcoded through 2027; beyond it the
 * business-day helpers throw. Catch-up clamps here so a visitor from further
 * out still gets the in-range span instead of nothing. November, not
 * December: planning December's dividend probes `previousBusinessDay` of
 * 2028-01-01, which is already past the calendar.
 */
const MAX_SIMULATED_DATE = "2027-11-30";

/** Match a plain two-line `debit → credit` entry (transfers post the same shape). */
function matchesFlow(entry: JournalEntry, debit: AccountId, credit: AccountId): boolean {
  return (
    entry.lines.length === 2 &&
    entry.lines.some((l) => l.direction === "debit" && l.accountId === debit) &&
    entry.lines.some((l) => l.direction === "credit" && l.accountId === credit)
  );
}

interface PlannedEvent {
  readonly date: string;
  /** Same-day ordering: inflows before outflows, dividends last (seed's scheme). */
  readonly priority: number;
  readonly run: () => void;
}

export function generateCatchUpData(
  rates: SeedRates,
  input: CatchUpInput,
): CatchUpData {
  const from = input.from;
  const to = input.to <= MAX_SIMULATED_DATE ? input.to : MAX_SIMULATED_DATE;
  if (to <= from || input.entries.length === 0) {
    return { entries: [], auditInputs: [] };
  }
  // Seeded per window so one catch-up is stable across retries while
  // successive windows draw fresh amounts.
  const rnd = mulberry32(input.seedNumber * 1_000_003 + daysBetween("2025-01-01", from));

  // ----- cadences and indexes, derived from the journal ---------------------
  let origin = input.entries[0].date; // first simulated day, for growth indexes
  for (const entry of input.entries) if (entry.date < origin) origin = entry.date;

  let payrollRuns = 0;
  let lastPayrollRun: string | null = null;
  let lastMmfAccrual: string | null = null;
  let lastMmfTouch: string | null = null;
  for (const entry of input.entries) {
    if (matchesFlow(entry, "ext:payroll", "payroll")) {
      payrollRuns += 1;
      if (lastPayrollRun === null || entry.date > lastPayrollRun) {
        lastPayrollRun = entry.date;
      }
    }
    if (matchesFlow(entry, "mmf", "ext:interest")) {
      if (lastMmfAccrual === null || entry.date > lastMmfAccrual) {
        lastMmfAccrual = entry.date;
      }
    }
    if (entry.lines.some((l) => l.accountId === "mmf")) {
      if (lastMmfTouch === null || entry.date > lastMmfTouch) {
        lastMmfTouch = entry.date;
      }
    }
  }
  // Dividends accrue from the last dividend, or from the first day money
  // reached the fund (the seed anchors the same way, on sweep settlement).
  lastMmfAccrual ??= lastMmfTouch;

  // ----- fold state ----------------------------------------------------------
  const balances = deriveBalances(input.entries);
  const entries: JournalEntry[] = [];
  const auditInputs: AuditEventInput[] = [];
  let entrySeq = 0;

  function post(postInput: {
    date: string;
    time: string;
    actor: string;
    description: string;
    debit: AccountId;
    credit: AccountId;
    amountCents: bigint;
  }): void {
    const postedAt = easternInstant(postInput.date, postInput.time).toISOString();
    const entry = journalEntry({
      id: `je:cu:${from}:${String(++entrySeq).padStart(3, "0")}`,
      date: postInput.date,
      postedAt,
      description: postInput.description,
      lines: [
        { accountId: postInput.debit, direction: "debit", amountCents: postInput.amountCents },
        { accountId: postInput.credit, direction: "credit", amountCents: postInput.amountCents },
      ],
    });
    entries.push(entry);
    for (const line of entry.lines) {
      const sign: bigint =
        (line.direction as LineDirection) === ACCOUNTS[line.accountId].normalBalance
          ? 1n
          : -1n;
      balances[line.accountId] += sign * line.amountCents;
    }
    auditInputs.push(
      journalAudit({
        timestamp: postedAt,
        actor: postInput.actor,
        entryId: entry.id,
        description: entry.description,
      }),
    );
  }

  /**
   * Make sure Operating can cover an outflow of `amountCents` on `date`,
   * sweeping from the money market in $250k steps when it cannot. Returns
   * false — the caller skips its event — once both accounts are exhausted.
   */
  function ensureOperating(amountCents: bigint, date: string): boolean {
    if (balances.operating >= amountCents) return true;
    const shortfall = amountCents - balances.operating;
    if (balances.mmf < shortfall) return false;
    const step = dollars(250_000);
    const rounded = ((shortfall + step - 1n) / step) * step;
    post({
      date,
      time: "09:00",
      actor: CONTROLLER,
      description: "Liquidity sweep from money market",
      debit: "operating",
      credit: "mmf",
      amountCents: rounded <= balances.mmf ? rounded : balances.mmf,
    });
    return true;
  }

  // ----- plan the window, drawing amounts in a fixed order -------------------
  const events: PlannedEvent[] = [];
  const plan = (date: string, priority: number, run: () => void): void => {
    if (date > from && date <= to) events.push({ date, priority, run });
  };

  // Payroll: continue every 14 days from the payday behind the last run in
  // the books (the run lands on the payday, or the business day before it
  // when the Friday is a holiday — the next Friday at or after the run date
  // is always the payday itself). Funding tops the payroll account up to the
  // cycle's amount the business day before; the run drains whatever is
  // there, which also settles a fund the seed posted without its run when
  // the window ended between the two.
  let payday: string;
  if (lastPayrollRun !== null) {
    payday = lastPayrollRun;
    while (dayOfWeek(payday) !== 5) payday = addDays(payday, 1);
    payday = addDays(payday, 14);
  } else {
    payday = from;
    while (dayOfWeek(payday) !== 5) payday = addDays(payday, 1);
  }
  for (let cycle = payrollRuns; payday <= to; cycle++, payday = addDays(payday, 14)) {
    const runDate = isBusinessDay(payday) ? payday : previousBusinessDay(payday);
    const fundDate = previousBusinessDay(runDate);
    const desiredCents = jitter(rnd, dollars(382_000) + dollars(4_500) * BigInt(cycle), 0.03);
    plan(fundDate, 3, () => {
      const topUp = desiredCents - balances.payroll;
      if (topUp <= 0n || !ensureOperating(topUp, fundDate)) return;
      post({
        date: fundDate,
        time: "14:45",
        actor: CONTROLLER,
        description: `Payroll funding sweep — cycle ${cycle + 1}`,
        debit: "payroll",
        credit: "operating",
        amountCents: topUp,
      });
    });
    plan(runDate, 4, () => {
      if (balances.payroll <= 0n) return; // funding was skipped — no run
      post({
        date: runDate,
        time: "08:05",
        actor: SYSTEM,
        description: "Bi-weekly payroll — Meridian Robotics staff",
        debit: "ext:payroll",
        credit: "payroll",
        amountCents: balances.payroll,
      });
    });
  }

  // Monthly vendors, revenue, and the month-end dividend — the seed's
  // formulas, with the month index `m` counted from the journal's first day
  // so amounts keep growing instead of restarting.
  const startMonth = from.slice(0, 7);
  const totalMonths = monthIndex(from, to);
  for (let i = 0; i <= totalMonths; i++) {
    const year =
      Number(startMonth.slice(0, 4)) +
      Math.floor((Number(startMonth.slice(5, 7)) - 1 + i) / 12);
    const month = ((Number(startMonth.slice(5, 7)) - 1 + i) % 12) + 1;
    const day = (d: number): string =>
      `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const m = monthIndex(origin, day(1));

    const vendor = (
      date: string,
      time: string,
      description: string,
      amountCents: bigint,
    ): void =>
      plan(date, 5, () => {
        if (!ensureOperating(amountCents, date)) return;
        post({
          date,
          time,
          actor: SYSTEM,
          description,
          debit: "ext:vendors",
          credit: "operating",
          amountCents,
        });
      });

    vendor(
      adjustForward(day(1)),
      "09:30",
      "Bayfront Fabrication Works — lab + office rent",
      dollars(34_500),
    );
    vendor(
      adjustForward(day(5)),
      "11:10",
      "Amazon Web Services — cloud infrastructure",
      jitter(rnd, dollars(81_000) + dollars(2_400) * BigInt(m), 0.08),
    );
    vendor(
      adjustForward(day(12)),
      "13:20",
      "Vouch — D&O and general liability insurance",
      dollars(6_850),
    );
    vendor(
      adjustForward(day(20)),
      "13:35",
      "SaaS batch — Datadog, Linear, Figma, GitHub",
      jitter(rnd, dollars(11_900), 0.1),
    );

    const midAmount = jitter(rnd, dollars(46_000) + dollars(8_500) * BigInt(m), 0.12);
    const midDate = adjustForward(day(15));
    plan(midDate, 1, () =>
      post({
        date: midDate,
        time: "16:20",
        actor: SYSTEM,
        description: `Pilot revenue — ${CUSTOMERS[m % CUSTOMERS.length]}`,
        debit: "operating",
        credit: "ext:revenue",
        amountCents: midAmount,
      }),
    );

    const nextMonthFirst = `${addDays(day(1), 32).slice(0, 7)}-01`;
    const monthEnd = previousBusinessDay(nextMonthFirst);
    const eomAmount = jitter(rnd, dollars(52_000) + dollars(9_000) * BigInt(m), 0.12);
    plan(monthEnd, 1, () =>
      post({
        date: monthEnd,
        time: "16:40",
        actor: SYSTEM,
        description: `Pilot revenue — ${CUSTOMERS[(m + 1) % CUSTOMERS.length]}`,
        debit: "operating",
        credit: "ext:revenue",
        amountCents: eomAmount,
      }),
    );
    plan(monthEnd, 8, () => {
      if (balances.mmf <= 0n || lastMmfAccrual === null) return;
      const days = daysBetween(lastMmfAccrual, monthEnd);
      if (days <= 0) return;
      const interest = accrueSimpleInterest(
        money(balances.mmf),
        rates.moneyMarketRatePct,
        days,
        360,
      ).cents;
      lastMmfAccrual = monthEnd;
      if (interest <= 0n) return;
      post({
        date: monthEnd,
        time: "17:30",
        actor: SYSTEM,
        description: `Money market dividend — ${days} days at ${rates.moneyMarketRatePct}%`,
        debit: "mmf",
        credit: "ext:interest",
        amountCents: interest,
      });
    });
  }

  // ----- run the plan in chronological order ---------------------------------
  events
    .map((event, index) => ({ event, index }))
    .sort(
      (a, b) =>
        a.event.date.localeCompare(b.event.date) ||
        a.event.priority - b.event.priority ||
        a.index - b.index,
    )
    .forEach(({ event }) => event.run());

  return { entries: Object.freeze(entries), auditInputs: Object.freeze(auditInputs) };
}
