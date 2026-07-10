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
import { deriveBalances } from "./accounts";
import { appendAudit } from "./audit";
import { tbillValueOn } from "./tbills";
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
  createTransfer(
    input: Omit<TransferDraftInput, "id">,
    options?: TransferActionOptions,
  ): TransferResult;
  advanceTransfer(
    transferId: string,
    action: TransferAction,
    options?: TransferActionOptions,
  ): TransferResult;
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
          const { transfer, entries, audit } = result.value;
          set((state) => ({
            transfers: { ...state.transfers, [transfer.id]: transfer },
            entries: [...state.entries, ...entries],
            auditLog: appendAudit(state.auditLog, audit),
          }));
          return result;
        }

        function ctx(options?: TransferActionOptions): TransferContext {
          return {
            now: options?.now ?? new Date(),
            actor: options?.actor ?? DEFAULT_ACTOR,
          };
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
            });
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
        };
      },
      {
        name: options.name ?? "idle-ledger",
        version: 1,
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
