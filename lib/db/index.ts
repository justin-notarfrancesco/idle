/**
 * Server-only entry point for the database. `DATABASE_URL` is a secret; this
 * module must never reach a client bundle, so it is poisoned with
 * `server-only` exactly like `lib/rates/index.ts`.
 *
 * The pool is created lazily on first use and cached on `globalThis` so dev
 * hot reloads don't leak connections.
 */

import "server-only";

import { createDb, type Db } from "./client";

export * as schema from "./schema";
export type { Db } from "./client";

const globalForDb = globalThis as unknown as { __idleDb?: Db };

/** The app-wide Drizzle handle, connected via `DATABASE_URL`. */
export function getDb(): Db {
  if (globalForDb.__idleDb === undefined) {
    const connectionString = process.env.DATABASE_URL;
    if (connectionString === undefined || connectionString === "") {
      throw new Error(
        "DATABASE_URL is not set — the persistent ledger needs a Neon Postgres connection string (see .env.example)",
      );
    }
    globalForDb.__idleDb = createDb({ connectionString }).db;
  }
  return globalForDb.__idleDb;
}
