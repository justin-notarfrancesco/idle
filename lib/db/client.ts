/**
 * Database client factory — plain node-postgres + Drizzle, no environment
 * access. Callers own the connection string: the app entry (`lib/db/index.ts`)
 * builds the singleton from `DATABASE_URL`, and the integration tests build
 * their own from `TEST_DATABASE_URL` so a test can never touch the app's
 * database by accident.
 *
 * node-postgres speaks to Neon like any other Postgres (use the pooled
 * `-pooler` connection string in serverless runtimes). Interactive
 * transactions — which the ledger's atomic writes require — work natively.
 */

import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

export interface CreateDbOptions {
  readonly connectionString: string;
  /** Cap concurrent connections; keep small under serverless. */
  readonly maxConnections?: number;
}

export function createDb(options: CreateDbOptions): { db: Db; pool: Pool } {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 5,
  });
  return { db: drizzle(pool, { schema }), pool };
}
