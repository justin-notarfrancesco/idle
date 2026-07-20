/**
 * The Zustand store holding Meridian's simulated state, persisted to
 * localStorage (ARCHITECTURE.md §3).
 *
 * Only facts are stored: journal entries, the audit log, transfers, and
 * T-bill positions. Account balances are always derived (`selectBalances`),
 * never written. All domain logic lives in the pure modules — actions here
 * just run a transition and fold its outcome into state.
 *
 * bigint does not survive JSON, so persistence uses a replacer/reviver pair
 * that round-trips cents through `{ "$bigint": "…" }`. Hydration is manual
 * (`skipHydration`): the debug page calls `persist.rehydrate()` in an effect,
 * which keeps server rendering from ever touching localStorage.
 */

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { formatCents } from "@/lib/money";
import { deriveBalances } from "./accounts";
import { appendAudit, journalAudit } from "./audit";
import { easternDate, easternInstant } from "./calendar";
import { generateCatchUpData, type CatchUpData } from "./catchup";
import { journalEntry } from "./journal";
import { tbillInterest, tbillValueOn } from "./tbills";
import {
  approveTransfer,
  createTransferDraft,
  failTransfer,
  initiateTransfer,
  rejectTransfer,
  settleTransfer,
  submitTransfer,
  type TransferContext,
  type TransferDraftInput,
} from "./transfers";
import type {
  AccountId,
  AuditEvent,
  JournalEntry,
  TBillPosition,
  Transfer,
  TransferAction,
  TransferResult,
} from "./types";
import { generateSeedData, type SeedOptions, type SeedRates } from "./seed";

export interface LedgerData {
  /** ISO instant the demo was last seeded; null = never (store is empty). */
  readonly seededAt: string | null;
  readonly seedNumber: number;
  readonly entries: readonly JournalEntry[];
  readonly auditLog: readonly AuditEvent[];
  readonly transfers: Readonly<Record<string, Transfer>>;
  readonly positions: readonly TBillPosition[];
  readonly nextTransferSeq: number;
  /**
   * The demo clock: how far ahead of the wall clock the simulation runs, in
   * milliseconds. Zero until the user advances time; never negative — the
   * demo can fast-forward through settlement days but never rewind through
   * history it already wrote.
   */
  readonly clockOffsetMs: number;
}

/** What one `advanceClock` call actually processed, for the UI to narrate. */
export interface ClockAdvanceReport {
  readonly settledTransferIds: readonly string[];
  readonly maturedPositionIds: readonly string[];
}

/** `advanceDemo`'s narration: what came due, plus the recurring activity written. */
export interface DemoAdvanceReport extends ClockAdvanceReport {
  /** Day-to-day journal entries written for the days the jump skipped. */
  readonly activityEntryCount: number;
}

export interface TransferActionOptions {
  readonly actor?: string;
  readonly now?: Date;
  /** Required context for `reject` and `fail`. */
  readonly reason?: string;
}

export interface LedgerActions {
  /** Wipe everything and regenerate history — the "reset demo" action. */
  resetDemo(rates: SeedRates, options?: SeedOptions): void;
  /**
   * Extend a previously seeded journal through today: append the recurring
   * activity (payroll, vendors, revenue, dividends) for every day since the
   * last simulated one, then process anything that came due in the meantime
   * (`advanceClock(0)`). No-op on a fresh or same-day ledger, so it is safe
   * to call on every hydration. `options.now` pins "today" in tests.
   */
  catchUpDemo(rates: SeedRates, options?: { readonly now?: Date }): void;
  createTransfer(
    input: Omit<TransferDraftInput, "id">,
    options?: TransferActionOptions,
  ): TransferResult;
  advanceTransfer(
    transferId: string,
    action: TransferAction,
    options?: TransferActionOptions,
  ): TransferResult;
  /**
   * Move the demo clock forward by `msDelta` (clamped at 0 — time only runs
   * one way) and process everything that became due: settle processing
   * transfers whose settlement date arrived, then mature T-bill positions
   * whose maturity date arrived — including positions opened by those very
   * settlements. Events run in chronological order so the audit log reads
   * like history, not like a batch job.
   */
  advanceClock(msDelta: number): ClockAdvanceReport;
  /**
   * The time controls' "time passed" action: move the demo clock forward by
   * `msDelta`, write the skipped days' recurring activity (payroll, vendors,
   * revenue, dividends — the same generator hydration catch-up uses), then
   * process everything that came due. `advanceClock` alone settles and
   * matures but leaves the skipped days blank, which reads as a company
   * frozen in amber — flat cash chart, empty activity feed — until the next
   * reload backfills them.
   */
  advanceDemo(msDelta: number, rates: SeedRates): DemoAdvanceReport;
}

export type LedgerStore = LedgerData & LedgerActions;

const EMPTY: LedgerData = {
  seededAt: null,
  seedNumber: 0,
  entries: [],
  auditLog: [],
  transfers: {},
  positions: [],
  nextTransferSeq: 1,
  clockOffsetMs: 0,
};

const DEFAULT_ACTOR = "demo-user";

// --- bigint-safe JSON --------------------------------------------------------

function replacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? { $bigint: value.toString() } : value;
}

function reviver(_key: string, value: unknown): unknown {
  if (
    typeof value === "object" &&
    value !== null &&
    "$bigint" in value &&
    typeof (value as { $bigint: unknown }).$bigint === "string"
  ) {
    return BigInt((value as { $bigint: string }).$bigint);
  }
  return value;
}

// --- persisted-blob health -----------------------------------------------------

/** The localStorage key the app-wide store persists under. */
export const LEDGER_STORAGE_KEY = "idle-ledger";

/**
 * True when a raw persisted blob will rehydrate into a usable ledger. Zustand
 * quietly falls back to empty state on a parse failure; the UI wants to know
 * the difference between "first visit" and "your saved demo is corrupt", so
 * it preflights the blob with this before rehydrating and offers a reset
 * instead of silently discarding history.
 */
export function isPersistedLedgerHealthy(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw, reviver);
    if (typeof parsed !== "object" || parsed === null) return false;
    const state = (parsed as { state?: unknown }).state;
    if (typeof state !== "object" || state === null) return false;
    const data = state as Record<string, unknown>;
    if (data.seededAt === null) return true; // explicitly empty is healthy
    const linesSurvived = (entry: unknown): boolean => {
      if (typeof entry !== "object" || entry === null) return false;
      const lines = (entry as { lines?: unknown }).lines;
      return (
        Array.isArray(lines) &&
        lines.every(
          (line: unknown) =>
            typeof line === "object" &&
            line !== null &&
            typeof (line as { amountCents?: unknown }).amountCents === "bigint",
        )
      );
    };
    return (
      typeof data.seededAt === "string" &&
      Array.isArray(data.entries) &&
      data.entries.every(linesSurvived) &&
      Array.isArray(data.auditLog) &&
      typeof data.transfers === "object" &&
      data.transfers !== null &&
      Array.isArray(data.positions)
    );
  } catch {
    return false;
  }
}

// --- store -------------------------------------------------------------------

export interface CreateLedgerStoreOptions {
  /** Storage backend; defaults to localStorage. Inject a fake in tests. */
  readonly storage?: StateStorage;
  /** Persistence key. */
  readonly name?: string;
}

export function createLedgerStore(options: CreateLedgerStoreOptions = {}) {
  return create<LedgerStore>()(
    persist(
      (set, get) => {
        function fold(result: TransferResult): TransferResult {
          if (!result.ok) return result;
          const { transfer, entries, audit, positions } = result.value;
          set((state) => ({
            transfers: { ...state.transfers, [transfer.id]: transfer },
            entries: [...state.entries, ...entries],
            auditLog: appendAudit(state.auditLog, audit),
            ...(positions !== undefined &&
              positions.length > 0 && {
                positions: [...state.positions, ...positions],
              }),
          }));
          return result;
        }

        function ctx(options?: TransferActionOptions): TransferContext {
          return {
            now: options?.now ?? new Date(),
            actor: options?.actor ?? DEFAULT_ACTOR,
          };
        }

        /**
         * Append the recurring day-to-day activity for every simulated day
         * after the journal's last, through `now`'s ET date. Returns how many
         * entries were written, or null when the journal already covers that
         * date. Settlements and maturities stay `advanceClock`'s job — both
         * callers run it right after, so the audit log keeps its order: the
         * days' activity first, then what came due.
         */
        function extendActivity(rates: SeedRates, now: Date): number | null {
          const state = get();
          if (state.entries.length === 0) return null;
          const to = easternDate(now);
          let from = state.entries[0].date;
          for (const entry of state.entries) {
            if (entry.date > from) from = entry.date;
          }
          if (to <= from) return null;
          let data: CatchUpData;
          try {
            data = generateCatchUpData(rates, {
              entries: state.entries,
              seedNumber: state.seedNumber,
              from,
              to,
            });
          } catch {
            // Generation is pure, so nothing was applied. Past the supported
            // Fed calendar (or any other planning failure) a stale chart
            // beats a crash — the dashboard still works.
            return 0;
          }
          if (data.entries.length === 0) return 0;
          set((s) => ({
            entries: [...s.entries, ...data.entries],
            auditLog: appendAudit(s.auditLog, [
              {
                timestamp: now.toISOString(),
                actor: "system",
                kind: "demo",
                description: `Demo caught up: ${from} → ${to}`,
              },
              ...data.auditInputs,
            ]),
          }));
          return data.entries.length;
        }

        return {
          ...EMPTY,

          resetDemo(rates, seedOptions) {
            const seedNumber = seedOptions?.seed ?? 1;
            const data = generateSeedData(rates, { ...seedOptions, seed: seedNumber });
            set({
              seededAt: new Date().toISOString(),
              seedNumber,
              entries: data.entries,
              auditLog: data.auditLog,
              transfers: data.transfers,
              positions: data.positions,
              nextTransferSeq: 1,
              clockOffsetMs: 0,
            });
          },

          catchUpDemo(rates, actionOptions) {
            const state = get();
            if (state.seededAt === null || state.entries.length === 0) return;
            const appended = extendActivity(rates, actionOptions?.now ?? demoNow(state));
            if (appended === null) return; // same-day reload — nothing to do
            // The world also settled and matured what came due while away.
            get().advanceClock(0);
          },

          createTransfer(input, actionOptions) {
            const seq = get().nextTransferSeq;
            const result = createTransferDraft(
              { ...input, id: `tr:${seq}` },
              ctx(actionOptions),
            );
            if (result.ok) {
              set({ nextTransferSeq: seq + 1 });
            }
            return fold(result);
          },

          advanceTransfer(transferId, action, actionOptions) {
            const transfer = get().transfers[transferId];
            if (transfer === undefined) {
              return { ok: false, error: { code: "transfer_not_found", transferId } };
            }
            const context = ctx(actionOptions);
            const reason = actionOptions?.reason ?? "No reason given";
            switch (action) {
              case "submit":
                return fold(submitTransfer(transfer, context));
              case "approve":
                return fold(approveTransfer(transfer, context));
              case "reject":
                return fold(rejectTransfer(transfer, context, reason));
              case "initiate": {
                const available = deriveBalances(get().entries)[transfer.fromAccountId];
                return fold(initiateTransfer(transfer, context, available));
              }
              case "settle":
                return fold(settleTransfer(transfer, context));
              case "fail":
                return fold(failTransfer(transfer, context, reason));
            }
          },

          advanceClock(msDelta) {
            const clockOffsetMs = get().clockOffsetMs + Math.max(0, msDelta);
            set({ clockOffsetMs });
            const now = new Date(Date.now() + clockOffsetMs);
            const today = easternDate(now);
            const settledTransferIds: string[] = [];
            const maturedPositionIds: string[] = [];

            // One due event at a time, earliest first, re-derived from fresh
            // state each round: settling a bill transfer opens a position
            // that may itself already be due to mature in the same jump.
            for (;;) {
              const state = get();
              let next: { instant: Date; run: () => boolean } | null = null;
              const consider = (instant: Date, run: () => boolean) => {
                if (next === null || instant < next.instant) next = { instant, run };
              };
              // A past-day event gets its bank-day timestamp; a same-day one
              // can't be stamped later than the clock we just advanced to.
              const clamp = (date: string, hhmm: string): Date => {
                const wallClock = easternInstant(date, hhmm);
                return wallClock <= now ? wallClock : now;
              };

              for (const transfer of Object.values(state.transfers)) {
                if (
                  transfer.status !== "processing" ||
                  transfer.expectedSettlementDate === undefined ||
                  transfer.expectedSettlementDate > today
                ) {
                  continue;
                }
                const instant = clamp(transfer.expectedSettlementDate, "16:30");
                consider(instant, () => {
                  const result = fold(
                    settleTransfer(transfer, { now: instant, actor: "system" }),
                  );
                  if (result.ok) settledTransferIds.push(transfer.id);
                  return result.ok;
                });
              }

              for (const position of state.positions) {
                if (position.status !== "open" || position.maturityDate > today) {
                  continue;
                }
                const instant = clamp(position.maturityDate, "09:05");
                consider(instant, () => {
                  const postedAt = instant.toISOString();
                  const entry = journalEntry({
                    id: `je:${position.id}:mature`,
                    date: position.maturityDate,
                    postedAt,
                    description: `T-bill matured — ${position.term} ${position.cusip}, face ${formatCents(position.faceValueCents)} redeemed`,
                    lines: [
                      {
                        accountId: "operating",
                        direction: "debit",
                        amountCents: position.faceValueCents,
                      },
                      {
                        accountId: "treasury",
                        direction: "credit",
                        amountCents: position.purchasePriceCents,
                      },
                      {
                        accountId: "ext:interest",
                        direction: "credit",
                        amountCents: tbillInterest(position),
                      },
                    ],
                  });
                  set((s) => ({
                    entries: [...s.entries, entry],
                    positions: s.positions.map((p) =>
                      p.id === position.id
                        ? Object.freeze({ ...p, status: "matured" as const })
                        : p,
                    ),
                    auditLog: appendAudit(s.auditLog, [
                      journalAudit({
                        timestamp: postedAt,
                        actor: "system",
                        entryId: entry.id,
                        description: entry.description,
                      }),
                    ]),
                  }));
                  maturedPositionIds.push(position.id);
                  return true;
                });
              }

              if (next === null) break;
              const progressed = (next as { run: () => boolean }).run();
              // Structurally unreachable (events are filtered to be legal),
              // but a stuck event must not spin the loop forever.
              if (!progressed) break;
            }

            return { settledTransferIds, maturedPositionIds };
          },

          advanceDemo(msDelta, rates) {
            const state = get();
            if (state.seededAt === null) {
              return { settledTransferIds: [], maturedPositionIds: [], activityEntryCount: 0 };
            }
            set({ clockOffsetMs: state.clockOffsetMs + Math.max(0, msDelta) });
            const activityEntryCount = extendActivity(rates, demoNow(get())) ?? 0;
            return { ...get().advanceClock(0), activityEntryCount };
          },
        };
      },
      {
        name: options.name ?? LEDGER_STORAGE_KEY,
        version: 2,
        // v1 → v2 added the demo clock; older persisted ledgers start at
        // real time. Anything else missing means a corrupt blob — reseed.
        migrate: (persisted, version) => {
          const state = persisted as LedgerData;
          if (version < 2) return { ...state, clockOffsetMs: 0 };
          return state;
        },
        storage: createJSONStorage(() => options.storage ?? localStorage, {
          replacer,
          reviver,
        }),
        partialize: (state): LedgerData => ({
          seededAt: state.seededAt,
          seedNumber: state.seedNumber,
          entries: state.entries,
          auditLog: state.auditLog,
          transfers: state.transfers,
          positions: state.positions,
          nextTransferSeq: state.nextTransferSeq,
          clockOffsetMs: state.clockOffsetMs,
        }),
        // Never hydrate during render (there is no localStorage on the
        // server); clients call useLedgerStore.persist.rehydrate() once.
        skipHydration: true,
      },
    ),
  );
}

/** The app-wide store instance. */
export const useLedgerStore = createLedgerStore();

// --- derived views -----------------------------------------------------------

/** Balances derived from the journal — the only way balances exist. */
export function selectBalances(state: LedgerData): Record<AccountId, bigint> {
  return deriveBalances(state.entries);
}

/**
 * Mark-to-model value of the open T-bill positions on `asOfDate`, plus the
 * unrealized accrual over cost. Matured positions are excluded — their value
 * already flowed back to Operating through the maturity entry.
 */
/** The simulation's current instant: wall clock plus the demo offset. */
export function demoNow(state: Pick<LedgerData, "clockOffsetMs">): Date {
  return new Date(Date.now() + state.clockOffsetMs);
}

/** Something the demo clock will make happen when its date arrives. */
export interface ClockEvent {
  /** ISO date the event becomes due. */
  readonly date: string;
  readonly kind: "settlement" | "maturity";
  /** Transfer or position id. */
  readonly refId: string;
}

/**
 * Every future settlement and maturity the clock can be advanced into,
 * earliest first — the time-controls menu is rendered straight from this.
 * Events whose date has already arrived sort first with today's date.
 */
export function selectClockSchedule(
  state: Pick<LedgerData, "transfers" | "positions">,
): readonly ClockEvent[] {
  const events: ClockEvent[] = [];
  for (const transfer of Object.values(state.transfers)) {
    if (transfer.status === "processing" && transfer.expectedSettlementDate !== undefined) {
      events.push({
        date: transfer.expectedSettlementDate,
        kind: "settlement",
        refId: transfer.id,
      });
    }
  }
  for (const position of state.positions) {
    if (position.status === "open") {
      events.push({ date: position.maturityDate, kind: "maturity", refId: position.id });
    }
  }
  return events.sort(
    (a, b) => a.date.localeCompare(b.date) || a.refId.localeCompare(b.refId),
  );
}

export function selectTreasuryValue(
  state: LedgerData,
  asOfDate: string,
): { valueCents: bigint; accruedCents: bigint } {
  let valueCents = 0n;
  let accruedCents = 0n;
  for (const position of state.positions) {
    if (position.status !== "open") continue;
    const value = tbillValueOn(position, asOfDate);
    valueCents += value;
    accruedCents += value - position.purchasePriceCents;
  }
  return { valueCents, accruedCents };
}
