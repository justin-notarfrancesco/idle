/**
 * Role enforcement at the ledger boundary. `guardLedger` wraps any
 * {@link LedgerBackend} so a role without `initiate_transfers` (a viewer)
 * gets the same read surface but typed `forbidden` errors from every
 * mutation — the rule "viewers can't initiate transfers" is structural at
 * the interface, not a matter of hiding buttons.
 *
 * Server code should only ever hand a viewer a guarded backend; UI checks
 * (`can(role, …)`) are a courtesy on top, never the enforcement.
 */

import type { LedgerBackend } from "@/lib/ledger";
import type { OrgRole } from "./roles";
import { can } from "./roles";

export function guardLedger<B extends LedgerBackend>(
  backend: B,
  role: OrgRole,
): LedgerBackend {
  if (can(role, "initiate_transfers")) return backend;
  const forbidden = {
    ok: false as const,
    error: { code: "forbidden" as const, role },
  };
  return {
    getSnapshot: () => backend.getSnapshot(),
    getBalances: () => backend.getBalances(),
    async createTransfer() {
      return forbidden;
    },
    async advanceTransfer() {
      return forbidden;
    },
  };
}
