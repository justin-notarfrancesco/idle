/**
 * The ledger backend interface — one surface, two implementations.
 *
 * - **Demo** ({@link createDemoLedgerBackend}): wraps the seeded in-memory
 *   Zustand store that powers the Meridian Robotics sandbox. Client-safe,
 *   synchronous underneath, promise-shaped here so callers can't tell the
 *   difference.
 * - **Postgres** (`lib/ledger/postgres.ts`, reached through the server-only
 *   `lib/ledger/server.ts`): the persistent, tenant-scoped implementation on
 *   Neon. Server code obtains one bound to a single organization.
 *
 * Both run the exact same pure state machine in `transfers.ts` — the backend
 * only decides where facts live. The demo-only affordances (reseeding, the
 * demo clock) are deliberately not part of this interface: they exist on the
 * store, not on the product surface.
 */

import type { TransferDraftInput } from "./transfers";
import type { LedgerStore, TransferActionOptions } from "./store";
import { selectBalances } from "./store";
import type {
  AccountId,
  AuditEvent,
  JournalEntry,
  TBillPosition,
  Transfer,
  TransferAction,
  TransferResult,
} from "./types";

/** Everything a ledger knows, read-only: facts, never derived state. */
export interface LedgerSnapshot {
  readonly entries: readonly JournalEntry[];
  readonly auditLog: readonly AuditEvent[];
  readonly transfers: Readonly<Record<string, Transfer>>;
  readonly positions: readonly TBillPosition[];
}

export interface LedgerBackend {
  getSnapshot(): Promise<LedgerSnapshot>;
  /** Balances derived from the journal — never stored (ARCHITECTURE.md). */
  getBalances(): Promise<Record<AccountId, bigint>>;
  createTransfer(
    input: Omit<TransferDraftInput, "id">,
    options?: TransferActionOptions,
  ): Promise<TransferResult>;
  advanceTransfer(
    transferId: string,
    action: TransferAction,
    options?: TransferActionOptions,
  ): Promise<TransferResult>;
}

/** The slice of a Zustand store handle the adapter needs. */
export interface DemoLedgerSource {
  getState(): LedgerStore;
}

/** Adapt the in-memory demo store to the shared {@link LedgerBackend}. */
export function createDemoLedgerBackend(store: DemoLedgerSource): LedgerBackend {
  return {
    async getSnapshot() {
      const state = store.getState();
      return {
        entries: state.entries,
        auditLog: state.auditLog,
        transfers: state.transfers,
        positions: state.positions,
      };
    },
    async getBalances() {
      return selectBalances(store.getState());
    },
    async createTransfer(input, options) {
      return store.getState().createTransfer(input, options);
    },
    async advanceTransfer(transferId, action, options) {
      return store.getState().advanceTransfer(transferId, action, options);
    },
  };
}
