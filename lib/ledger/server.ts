/**
 * Server-only entry point for the persistent ledger — the Postgres twin of
 * the demo store exported from `./index`. Import this (never `./postgres`
 * directly) from server components, route handlers, and server actions.
 *
 * Excluded from unit coverage like `lib/rates/index.ts`: it binds env-backed
 * singletons that only exist inside the Next.js runtime. The implementation
 * it wraps is integration-tested in `postgres.test.ts` against a real
 * Postgres (a Neon branch per PR in CI).
 */

import "server-only";

import { getDb } from "@/lib/db";
import {
  createPostgresLedgerBackend,
  provisionOrganization,
  type PostgresLedgerBackend,
  type ProvisionOrganizationInput,
} from "./postgres";

export type { LedgerBackend, LedgerSnapshot } from "./backend";
export type { PostgresLedgerBackend } from "./postgres";

/**
 * The persistent ledger for one organization, with every mutation attributed
 * to `actor` (the authenticated user) unless a call overrides it, and every
 * audit event stamped with `source` (request origin) when one is known.
 */
export function getLedgerForOrg(
  orgId: string,
  actor: string,
  source?: string,
): PostgresLedgerBackend {
  return createPostgresLedgerBackend(getDb(), { orgId, actor, source });
}

/** Create an org (owner membership + chart of accounts); returns its id. */
export async function createOrganization(
  input: ProvisionOrganizationInput,
): Promise<string> {
  return provisionOrganization(getDb(), input);
}
