/**
 * The Plaid client and its configuration — server-only, and lazy so the app
 * builds and runs without Plaid keys (bank surfaces then say so instead of
 * crashing; the demo never needs Plaid at all). The same shape as
 * `lib/billing/stripe.ts`, because it solves the same problem.
 *
 * `PLAID_CLIENT_ID`, `PLAID_SECRET`, and `PLAID_TOKEN_ENC_KEY` are secrets
 * and must never reach a client bundle — same rule as `DATABASE_URL`.
 *
 * `PLAID_ENV` picks the Plaid environment and defaults to `sandbox`.
 * Production credentials stay out until counsel confirms the privacy
 * footing for handling real bank data (docs/compliance.md) — the same gate
 * discipline as Stripe live mode.
 */

import "server-only";

import { Configuration, PlaidApi, PlaidEnvironments } from "plaid";
import { parseTokenKey } from "./crypto";

export type PlaidEnv = "sandbox" | "production";

export function plaidEnv(): PlaidEnv {
  const env = process.env.PLAID_ENV;
  if (env === undefined || env === "" || env === "sandbox") return "sandbox";
  if (env === "production") return "production";
  throw new Error(`PLAID_ENV must be "sandbox" or "production", got "${env}"`);
}

/** True when bank connections can work at all in this environment. */
export function isBankDataConfigured(): boolean {
  return (
    (process.env.PLAID_CLIENT_ID ?? "") !== "" &&
    (process.env.PLAID_SECRET ?? "") !== "" &&
    (process.env.PLAID_TOKEN_ENC_KEY ?? "") !== ""
  );
}

const globalForPlaid = globalThis as unknown as { __idlePlaid?: PlaidApi };

/** The shared Plaid client. Throws when bank data isn't configured. */
export function getPlaidClient(): PlaidApi {
  if (globalForPlaid.__idlePlaid === undefined) {
    const clientId = process.env.PLAID_CLIENT_ID;
    const secret = process.env.PLAID_SECRET;
    if (clientId === undefined || clientId === "" || secret === undefined || secret === "") {
      throw new Error(
        "PLAID_CLIENT_ID / PLAID_SECRET are not set — bank connections need Plaid keys (see .env.example)",
      );
    }
    globalForPlaid.__idlePlaid = new PlaidApi(
      new Configuration({
        basePath: PlaidEnvironments[plaidEnv()],
        baseOptions: {
          headers: { "PLAID-CLIENT-ID": clientId, "PLAID-SECRET": secret },
        },
      }),
    );
  }
  return globalForPlaid.__idlePlaid;
}

/** The at-rest encryption key for access tokens (`lib/bank/crypto.ts`). */
export function tokenEncryptionKey(): Buffer {
  const key = process.env.PLAID_TOKEN_ENC_KEY;
  if (key === undefined || key === "") {
    throw new Error(
      "PLAID_TOKEN_ENC_KEY is not set — generate one with `openssl rand -base64 32` (see .env.example)",
    );
  }
  return parseTokenKey(key);
}
