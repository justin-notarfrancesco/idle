/**
 * Deterministic history generator for the Meridian Robotics demo.
 *
 * Produces ~6 months of plausible startup treasury activity ending at
 * `endDate`: bi-weekly payroll on alternating Fridays, monthly vendor and
 * AWS payments, growing pilot revenue, two equity tranches ($8M + $6M of the
 * $14M raised), money-market sweeps run through the real transfer state
 * machine, and T-bill purchases priced from the LIVE auction rates handed in.
 *
 * Everything is a pure function of `(rates, seed, endDate)` — the PRNG is a
 * seeded mulberry32 and amounts are drawn in a fixed order — so the demo is
 * stable across reloads and the property tests can hammer arbitrary seeds.
 */

import {
  accrueSimpleInterest,
  divideRounded,
  formatCents,
  isBusinessDay,
  money,
  nextBusinessDay,
  previousBusinessDay,
} from "@/lib/money";
import type { BillAuction, BillTerm } from "@/lib/rates/types";
import { ACCOUNT_IDS, ACCOUNTS, INTERNAL_ACCOUNT_IDS } from "./accounts";
import { appendAudit, journalAudit } from "./audit";
import { addDays, dayOfWeek, daysBetween, easternInstant } from "./calendar";
import { journalEntry } from "./journal";
import { purchaseTBill, tbillInterest } from "./tbills";
import {
  approveTransfer,
  createTransferDraft,
  initiateTransfer,
  rejectTransfer,
  settleTransfer,
  submitTransfer,
  type TransferContext,
} from "./transfers";
import type {
  AccountId,
  AuditEvent,
  AuditEventInput,
  JournalEntry,
  LineDirection,
  TBillPosition,
  Transfer,
  TransferResult,
} from "./types";

export interface SeedRates {
  /** Live auction results — T-bill purchases capture their rates. */
  readonly auctions: readonly BillAuction[];
  /**
   * Overnight rate driving money-market dividends, decimal percent string
   * (the rates bundle's SOFR print is the natural choice).
   */
  readonly moneyMarketRatePct: string;
}

export interface SeedOptions {
  readonly seed?: number;
  /**
   * Last simulated day, ISO date. Defaults to today (UTC). The ~6-month
   * window before it must lie inside lib/money's supported Fed calendar.
   */
  readonly endDate?: string;
}

export interface SeedData {
  readonly entries: readonly JournalEntry[];
  readonly auditLog: readonly AuditEvent[];
  readonly transfers: Readonly<Record<string, Transfer>>;
  readonly positions: readonly TBillPosition[];
}

/** Simulated history length. 183 days ≈ 6 months. */
const SEED_DAYS = 183;

// The cast of characters and the helpers below are shared with catchup.ts,
// which extends a seeded journal with more of the same activity — the two
// generators must draw from identical formulas or a caught-up ledger would
// visibly change texture at the old seed boundary.
export const CONTROLLER = "maya@meridianrobotics.dev";
export const CFO = "priya@meridianrobotics.dev";
export const SYSTEM = "system";

export const CUSTOMERS = [
  "Atlas Fabrication",
  "Nimbus Logistics",
  "Helios Automotive",
] as const;

/** Standard 32-bit PRNG; deterministic for a given seed, uniform in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `base` ± `spreadPct` (e.g. 0.05 = ±5%), exact bigint arithmetic. */
export function jitter(rnd: () => number, baseCents: bigint, spreadPct: number): bigint {
  const bps = Math.round((rnd() * 2 - 1) * spreadPct * 10_000);
  return divideRounded(baseCents * BigInt(10_000 + bps), 10_000n);
}

export function dollars(n: number): bigint {
  return BigInt(n) * 100n;
}

/** The date itself if it is a business day, else the next business day. */
export function adjustForward(date: string): string {
  return isBusinessDay(date) ? date : nextBusinessDay(date);
}

/** Whole months from the month of `from` to the month of `to`. */
export function monthIndex(from: string, to: string): number {
  const [fy, fm] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const [ty, tm] = [Number(to.slice(0, 4)), Number(to.slice(5, 7))];
  return (ty - fy) * 12 + (tm - fm);
}

interface PlannedEvent {
  readonly date: string;
  /** Same-day ordering: inflows before outflows, dividends last. */
  readonly priority: number;
  readonly run: () => void;
}

export function generateSeedData(
  rates: SeedRates,
  options: SeedOptions = {},
): SeedData {
  const seed = options.seed ?? 1;
  const endDate = options.endDate ?? new Date().toISOString().slice(0, 10);
  const startDate = addDays(endDate, -SEED_DAYS);
  const rnd = mulberry32(seed);

  // ----- fold state ---------------------------------------------------------
  const entries: JournalEntry[] = [];
  const auditInputs: AuditEventInput[] = [];
  const transfers: Record<string, Transfer> = {};
  const positions: TBillPosition[] = [];
  const balances = Object.fromEntries(
    ACCOUNT_IDS.map((id) => [id, 0n]),
  ) as Record<AccountId, bigint>;
  let entrySeq = 0;
  let lastMmfAccrual: string | null = null;

  function applyLines(
    lines: readonly { accountId: AccountId; direction: LineDirection; amountCents: bigint }[],
  ): void {
    for (const line of lines) {
      const sign = line.direction === ACCOUNTS[line.accountId].normalBalance ? 1n : -1n;
      balances[line.accountId] += sign * line.amountCents;
    }
    // The simulated company never overdraws — if a tuning change breaks
    // this, fail loudly here rather than shipping an implausible history.
    for (const id of INTERNAL_ACCOUNT_IDS) {
      if (balances[id] < 0n) {
        throw new Error(
          `Seed generator overdrew ${id} (${balances[id]} cents) — event amounts or dates need retuning`,
        );
      }
    }
  }

  function post(input: {
    date: string;
    time: string;
    actor: string;
    description: string;
    debit: AccountId;
    credit: AccountId;
    amountCents: bigint;
  }): void {
    const postedAt = easternInstant(input.date, input.time).toISOString();
    const entry = journalEntry({
      id: `je:seed:${String(++entrySeq).padStart(4, "0")}`,
      date: input.date,
      postedAt,
      description: input.description,
      lines: [
        { accountId: input.debit, direction: "debit", amountCents: input.amountCents },
        { accountId: input.credit, direction: "credit", amountCents: input.amountCents },
      ],
    });
    entries.push(entry);
    applyLines(entry.lines);
    auditInputs.push(
      journalAudit({
        timestamp: postedAt,
        actor: input.actor,
        entryId: entry.id,
        description: entry.description,
      }),
    );
  }

  /** Unwrap a machine result — a seed transition failing is a bug. */
  function must(result: TransferResult): void {
    if (!result.ok) {
      throw new Error(`Seed generator produced an illegal transfer transition: ${result.error.code}`);
    }
    const { transfer, entries: newEntries, audit } = result.value;
    transfers[transfer.id] = transfer;
    for (const entry of newEntries) {
      entries.push(entry);
      applyLines(entry.lines);
    }
    auditInputs.push(...audit);
    positions.push(...(result.value.positions ?? []));
  }

  function ctx(date: string, time: string, actor: string): TransferContext {
    return { now: easternInstant(date, time), actor };
  }

  // ----- plan every event, drawing amounts in a fixed order -----------------
  const events: PlannedEvent[] = [];
  const plan = (date: string, priority: number, run: () => void): void => {
    if (date >= startDate && date <= endDate) events.push({ date, priority, run });
  };

  // Equity tranches: $8M opening wire, $6M follow-on ≈ four months in.
  plan(adjustForward(startDate), 0, () =>
    post({
      date: adjustForward(startDate),
      time: "09:15",
      actor: SYSTEM,
      description: "Series Seed tranche 1 — wire from Andromeda Capital",
      debit: "operating",
      credit: "ext:equity",
      amountCents: dollars(8_000_000),
    }),
  );
  const tranche2Date = adjustForward(addDays(startDate, 100));
  plan(tranche2Date, 0, () =>
    post({
      date: tranche2Date,
      time: "09:40",
      actor: SYSTEM,
      description: "Series Seed tranche 2 — wire from Andromeda Capital",
      debit: "operating",
      credit: "ext:equity",
      amountCents: dollars(6_000_000),
    }),
  );

  // Payroll: every other Friday, moved earlier when the Friday is a holiday.
  // The funding sweep lands the previous business day so the payroll account
  // is covered before the run debits it.
  let payday = addDays(startDate, 4);
  while (dayOfWeek(payday) !== 5) payday = addDays(payday, 1);
  for (let cycle = 0; payday <= endDate; cycle++, payday = addDays(payday, 14)) {
    const runDate = isBusinessDay(payday) ? payday : previousBusinessDay(payday);
    const fundDate = previousBusinessDay(runDate);
    const amountCents = jitter(rnd, dollars(382_000) + dollars(4_500) * BigInt(cycle), 0.03);
    plan(fundDate, 3, () =>
      post({
        date: fundDate,
        time: "14:45",
        actor: CONTROLLER,
        description: `Payroll funding sweep — cycle ${cycle + 1}`,
        debit: "payroll",
        credit: "operating",
        amountCents,
      }),
    );
    plan(runDate, 4, () =>
      post({
        date: runDate,
        time: "08:05",
        actor: SYSTEM,
        description: "Bi-weekly payroll — Meridian Robotics staff",
        debit: "ext:payroll",
        credit: "payroll",
        amountCents,
      }),
    );
  }

  // Monthly vendors and revenue, keyed off calendar days adjusted forward to
  // a business day. Amounts drift upward month over month: infra scales and
  // pilots convert.
  const totalMonths = monthIndex(startDate, endDate);
  const startMonth = startDate.slice(0, 7);
  for (let m = 0; m <= totalMonths; m++) {
    const year = Number(startMonth.slice(0, 4)) + Math.floor((Number(startMonth.slice(5, 7)) - 1 + m) / 12);
    const month = ((Number(startMonth.slice(5, 7)) - 1 + m) % 12) + 1;
    const day = (d: number): string =>
      `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

    const rentDate = adjustForward(day(1));
    plan(rentDate, 5, () =>
      post({
        date: rentDate,
        time: "09:30",
        actor: SYSTEM,
        description: "Bayfront Fabrication Works — lab + office rent",
        debit: "ext:vendors",
        credit: "operating",
        amountCents: dollars(34_500),
      }),
    );

    const awsAmount = jitter(rnd, dollars(81_000) + dollars(2_400) * BigInt(m), 0.08);
    const awsDate = adjustForward(day(5));
    plan(awsDate, 5, () =>
      post({
        date: awsDate,
        time: "11:10",
        actor: SYSTEM,
        description: "Amazon Web Services — cloud infrastructure",
        debit: "ext:vendors",
        credit: "operating",
        amountCents: awsAmount,
      }),
    );

    const insuranceDate = adjustForward(day(12));
    plan(insuranceDate, 5, () =>
      post({
        date: insuranceDate,
        time: "13:20",
        actor: SYSTEM,
        description: "Vouch — D&O and general liability insurance",
        debit: "ext:vendors",
        credit: "operating",
        amountCents: dollars(6_850),
      }),
    );

    const saasAmount = jitter(rnd, dollars(11_900), 0.1);
    const saasDate = adjustForward(day(20));
    plan(saasDate, 5, () =>
      post({
        date: saasDate,
        time: "13:35",
        actor: SYSTEM,
        description: "SaaS batch — Datadog, Linear, Figma, GitHub",
        debit: "ext:vendors",
        credit: "operating",
        amountCents: saasAmount,
      }),
    );

    const midAmount = jitter(rnd, dollars(46_000) + dollars(8_500) * BigInt(m), 0.12);
    const midDate = adjustForward(day(15));
    const midCustomer = CUSTOMERS[m % CUSTOMERS.length];
    plan(midDate, 1, () =>
      post({
        date: midDate,
        time: "16:20",
        actor: SYSTEM,
        description: `Pilot revenue — ${midCustomer}`,
        debit: "operating",
        credit: "ext:revenue",
        amountCents: midAmount,
      }),
    );

    // Last business day of the month: a second revenue deposit and the
    // money-market dividend accrual. Day 1 + 32 always lands in the next
    // month, so its month's first day minus one business day is our target.
    const nextMonthFirst = `${addDays(day(1), 32).slice(0, 7)}-01`;
    const monthEnd = previousBusinessDay(nextMonthFirst);
    const eomAmount = jitter(rnd, dollars(52_000) + dollars(9_000) * BigInt(m), 0.12);
    const eomCustomer = CUSTOMERS[(m + 1) % CUSTOMERS.length];
    plan(monthEnd, 1, () =>
      post({
        date: monthEnd,
        time: "16:40",
        actor: SYSTEM,
        description: `Pilot revenue — ${eomCustomer}`,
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

  // Money-market sweeps, run through the real state machine. Sweep 1
  // initiates before the 2 PM ET cutoff (settles same day); sweep 2 initiates
  // after it (settles next business day) — both branches stay exercised.
  function planSweep(input: {
    id: string;
    openDate: string;
    amountCents: bigint;
    initiateTime: string;
    memo: string;
  }): void {
    const settleDate = expectedSettlement(input.openDate, input.initiateTime);
    plan(input.openDate, 7, () => {
      must(
        createTransferDraft(
          {
            id: input.id,
            fromAccountId: "operating",
            toAccountId: "mmf",
            amountCents: input.amountCents,
            memo: input.memo,
          },
          ctx(input.openDate, "10:02", CONTROLLER),
        ),
      );
      must(submitTransfer(transfers[input.id], ctx(input.openDate, "10:03", CONTROLLER)));
      must(approveTransfer(transfers[input.id], ctx(input.openDate, "11:20", CFO)));
      must(
        initiateTransfer(
          transfers[input.id],
          ctx(input.openDate, input.initiateTime, CONTROLLER),
          balances.operating,
        ),
      );
    });
    plan(settleDate, 7, () => {
      must(settleTransfer(transfers[input.id], ctx(settleDate, "16:30", SYSTEM)));
      lastMmfAccrual ??= settleDate;
    });
  }

  planSweep({
    id: "tr:seed:1",
    openDate: adjustForward(addDays(startDate, 20)),
    amountCents: dollars(1_500_000),
    initiateTime: "11:45",
    memo: "Idle cash sweep to money market",
  });
  planSweep({
    id: "tr:seed:2",
    openDate: adjustForward(addDays(startDate, 120)),
    amountCents: dollars(1_200_000),
    initiateTime: "15:07",
    memo: "Post-tranche idle cash sweep to money market",
  });

  // A rejected sweep, for a complete history.
  const rejectedDate = adjustForward(addDays(startDate, 62));
  plan(rejectedDate, 7, () => {
    must(
      createTransferDraft(
        {
          id: "tr:seed:3",
          fromAccountId: "operating",
          toAccountId: "mmf",
          amountCents: dollars(500_000),
          memo: "Additional money market sweep",
        },
        ctx(rejectedDate, "10:15", CONTROLLER),
      ),
    );
    must(submitTransfer(transfers["tr:seed:3"], ctx(rejectedDate, "10:16", CONTROLLER)));
    must(
      rejectTransfer(
        transfers["tr:seed:3"],
        ctx(rejectedDate, "14:50", CFO),
        "Hold until the Q3 hiring plan is finalized",
      ),
    );
  });

  // A sweep awaiting approval on the last simulated day — something for the
  // demo user to act on.
  const pendingDate = adjustForward(endDate) <= endDate ? adjustForward(endDate) : previousBusinessDay(endDate);
  plan(pendingDate, 7, () => {
    must(
      createTransferDraft(
        {
          id: "tr:seed:4",
          fromAccountId: "operating",
          toAccountId: "mmf",
          amountCents: dollars(750_000),
          memo: "Idle cash sweep to money market",
        },
        ctx(pendingDate, "09:40", CONTROLLER),
      ),
    );
    must(submitTransfer(transfers["tr:seed:4"], ctx(pendingDate, "09:41", CONTROLLER)));
  });

  // T-bill ladder: three purchases priced from the live auction rates.
  const buys: readonly { offset: number; term: BillTerm; face: bigint }[] = [
    { offset: 30, term: "13-week", face: dollars(1_500_000) },
    { offset: 105, term: "26-week", face: dollars(2_000_000) },
    { offset: 140, term: "13-week", face: dollars(1_250_000) },
  ];
  buys.forEach((buy, i) => {
    const auction = rates.auctions.find((a) => a.term === buy.term);
    if (auction === undefined) {
      throw new RangeError(`No ${buy.term} auction in the rates bundle`);
    }
    const buyDate = adjustForward(addDays(startDate, buy.offset));
    const position = purchaseTBill({
      id: `tb:seed:${i + 1}`,
      faceValueCents: buy.face,
      purchaseDate: buyDate,
      quote: auction,
    });
    const matures = position.maturityDate <= endDate;
    positions.push(
      matures ? Object.freeze({ ...position, status: "matured" as const }) : position,
    );
    plan(buyDate, 6, () =>
      post({
        date: buyDate,
        time: "10:30",
        actor: CONTROLLER,
        description: `T-bill purchase — ${buy.term} ${auction.cusip}, face ${formatCents(buy.face)} at ${auction.highRate}% discount`,
        debit: "treasury",
        credit: "operating",
        amountCents: position.purchasePriceCents,
      }),
    );
    if (matures) {
      plan(position.maturityDate, 2, () => {
        const postedAt = easternInstant(position.maturityDate, "09:05").toISOString();
        const entry = journalEntry({
          id: `je:seed:${String(++entrySeq).padStart(4, "0")}`,
          date: position.maturityDate,
          postedAt,
          description: `T-bill matured — ${buy.term} ${auction.cusip}, face ${formatCents(buy.face)} redeemed`,
          lines: [
            { accountId: "operating", direction: "debit", amountCents: position.faceValueCents },
            { accountId: "treasury", direction: "credit", amountCents: position.purchasePriceCents },
            { accountId: "ext:interest", direction: "credit", amountCents: tbillInterest(position) },
          ],
        });
        entries.push(entry);
        applyLines(entry.lines);
        auditInputs.push(
          journalAudit({
            timestamp: postedAt,
            actor: SYSTEM,
            entryId: entry.id,
            description: entry.description,
          }),
        );
      });
    }
  });

  // ----- run the plan in chronological order --------------------------------
  events
    .map((event, index) => ({ event, index }))
    .sort(
      (a, b) =>
        a.event.date.localeCompare(b.event.date) ||
        a.event.priority - b.event.priority ||
        a.index - b.index,
    )
    .forEach(({ event }) => event.run());

  const auditLog = appendAudit(
    [
      Object.freeze({
        seq: 0,
        timestamp: easternInstant(adjustForward(startDate), "08:00").toISOString(),
        actor: SYSTEM,
        kind: "demo" as const,
        description: `Demo seeded (seed ${seed}): ${startDate} → ${endDate}, Meridian Robotics`,
      }),
    ],
    auditInputs,
  );

  return {
    entries: Object.freeze(entries),
    auditLog,
    transfers: Object.freeze(transfers),
    positions: Object.freeze(positions),
  };
}

/** Settlement date for a sweep initiated on `date` at `hhmm` ET (plan-time twin of initiateTransfer's stamp). */
function expectedSettlement(date: string, hhmm: string): string {
  // Mirrors lib/money's effectiveSettlementDate against the 2 PM cutoff.
  const [h, m] = [Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))];
  const beforeCutoff = h * 60 + m < 14 * 60;
  if (isBusinessDay(date) && beforeCutoff) return date;
  return nextBusinessDay(date);
}
