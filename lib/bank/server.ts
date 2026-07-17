/**
 * Server-only orchestration between the Plaid client (`./plaid`) and the
 * database service (`./service`): sync connected items, interpret Plaid
 * failures through the pure lifecycle rules (`./webhook`), verify webhook
 * signatures, and hand pages one request-cached read of an org's bank data.
 *
 * Token discipline, end to end: the access token is decrypted here, lives in
 * a local for the duration of the Plaid calls, and is never returned, thrown,
 * logged, or audited. Plaid request errors are reduced to their `error_code`
 * ({@link PlaidRequestError}) before they propagate — the raw error object
 * carries the request headers and body, i.e. the secret and the token.
 */

import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { decodeProtectedHeader, importJWK, jwtVerify, type JWK } from "jose";
import { getDb } from "@/lib/db";
import { addDays, easternDate } from "@/lib/ledger/calendar";
import { centsFromPlaidAmount } from "./analytics";
import { decryptToken } from "./crypto";
import { getPlaidClient, tokenEncryptionKey } from "./plaid";
import {
  applyBalanceSync,
  applyTransactionsSync,
  findItemByPlaidId,
  listBankItems,
  listBankTransactions,
  listSyncableItems,
  markBankItemRepaired,
  markBankItemStatus,
  type BankActor,
  type BankItem,
  type BankTransactionRow,
  type TransactionUpsert,
} from "./service";
import {
  actionForPlaidError,
  plaidErrorCode,
  PlaidRequestError,
  type BankItemAction,
} from "./webhook";

/** The audit-log actor for lifecycle changes Plaid reports on its own. */
export const PLAID_ACTOR: BankActor = { label: "Plaid" };

// ---------------------------------------------------------------------------
// Reads for pages

export interface OrgBankData {
  readonly items: readonly BankItem[];
  /** Posted + pending transactions covering the trailing-year window. */
  readonly transactions: readonly BankTransactionRow[];
}

/**
 * Everything the workspace pages need about an org's bank connections, one
 * lookup per request. Transactions reach back far enough to cover the
 * trailing-year yield-lost window plus reconstruction slack.
 */
export const getBankDataForOrg = cache(async (orgId: string): Promise<OrgBankData> => {
  const db = getDb();
  const from = addDays(easternDate(new Date()), -370);
  const [items, transactions] = await Promise.all([
    listBankItems(db, orgId),
    listBankTransactions(db, orgId, from),
  ]);
  return { items, transactions };
});

// ---------------------------------------------------------------------------
// Syncing

interface SyncableItem {
  readonly itemId: string;
  readonly accessTokenCiphertext: string;
  readonly transactionsCursor: string | null;
}

/**
 * Pull fresh balances and transactions for one item. On a Plaid error that
 * speaks to the connection's lifecycle (login required, revoked) the item is
 * marked accordingly and the sync ends quietly — the UI surfaces the status;
 * anything else propagates as a sanitized {@link PlaidRequestError}.
 */
export async function syncBankItem(
  orgId: string,
  item: SyncableItem,
  institutionName: string,
): Promise<void> {
  const db = getDb();
  const plaid = getPlaidClient();
  const accessToken = decryptToken(item.accessTokenCiphertext, tokenEncryptionKey());
  try {
    const balances = await plaid.accountsBalanceGet({ access_token: accessToken });
    await applyBalanceSync(
      db,
      orgId,
      item.itemId,
      balances.data.accounts.map((account) => ({
        accountId: account.account_id,
        availableCents:
          account.balances.available === null
            ? null
            : centsFromPlaidAmount(account.balances.available),
        currentCents:
          account.balances.current === null
            ? null
            : centsFromPlaidAmount(account.balances.current),
      })),
    );

    let cursor = item.transactionsCursor ?? undefined;
    let hasMore = true;
    while (hasMore) {
      const page = await plaid.transactionsSync({
        access_token: accessToken,
        cursor,
        count: 500,
      });
      const toUpsert = (t: {
        transaction_id: string;
        account_id: string;
        date: string;
        name?: string | null;
        merchant_name?: string | null;
        amount: number;
        pending: boolean;
      }): TransactionUpsert => ({
        id: t.transaction_id,
        accountId: t.account_id,
        date: t.date,
        name: t.merchant_name ?? t.name ?? "Transaction",
        amountCents: centsFromPlaidAmount(t.amount),
        pending: t.pending,
      });
      await applyTransactionsSync(db, orgId, item.itemId, {
        added: page.data.added.map(toUpsert),
        modified: page.data.modified.map(toUpsert),
        removed: page.data.removed.map((t) => t.transaction_id),
        nextCursor: page.data.next_cursor,
      });
      cursor = page.data.next_cursor;
      hasMore = page.data.has_more;
    }
  } catch (error) {
    const code = plaidErrorCode(error);
    const action = actionForPlaidError(code);
    if (action === "login_required" || action === "revoked") {
      await applyLifecycleAction(orgId, item.itemId, institutionName, action);
      return;
    }
    throw new PlaidRequestError(code);
  }
}

/** Sync every active item an org has. Used by the refresh action. */
export async function syncOrgBankData(orgId: string): Promise<void> {
  const db = getDb();
  const items = await listSyncableItems(db, orgId);
  const names = new Map(
    (await listBankItems(db, orgId)).map((item) => [item.id, item.institutionName]),
  );
  for (const item of items) {
    await syncBankItem(orgId, item, names.get(item.itemId) ?? "bank");
  }
}

/** Apply a lifecycle decision (from a webhook or an API error) to an item. */
export async function applyLifecycleAction(
  orgId: string,
  itemId: string,
  institutionName: string,
  action: Exclude<BankItemAction, "sync" | "ignore">,
): Promise<void> {
  const db = getDb();
  switch (action) {
    case "login_required":
      await markBankItemStatus(db, {
        orgId,
        itemId,
        status: "login_required",
        actor: PLAID_ACTOR,
        description: `${institutionName} needs to be reconnected`,
      });
      return;
    case "repaired":
      await markBankItemRepaired(db, {
        orgId,
        itemId,
        actor: PLAID_ACTOR,
        institutionName,
      });
      return;
    case "revoked":
      await markBankItemStatus(db, {
        orgId,
        itemId,
        status: "revoked",
        actor: PLAID_ACTOR,
        description: `Access to ${institutionName} was revoked — the connection's token has been discarded`,
      });
      return;
  }
}

/** Resolve a webhook's `item_id` to the row it concerns (or null). */
export async function resolveWebhookItem(plaidItemId: string) {
  const db = getDb();
  const item = await findItemByPlaidId(db, plaidItemId);
  if (item === null) return null;
  const items = await listBankItems(db, item.orgId);
  return {
    ...item,
    institutionName:
      items.find((i) => i.id === item.itemId)?.institutionName ?? "bank",
  };
}

// ---------------------------------------------------------------------------
// Webhook signature verification

/**
 * Verification keys, cached per key id — Plaid rotates them rarely and the
 * fetch costs a round trip per webhook otherwise.
 */
const verificationKeys = new Map<string, JWK>();

/**
 * Verify a Plaid webhook per Plaid's scheme: the `plaid-verification`
 * header is an ES256 JWT whose key is fetched from Plaid by `kid`, and whose
 * `request_body_sha256` claim must match the raw body. Returns true only
 * for a fully verified request; any failure — missing header, unknown key,
 * bad signature, stale token, body mismatch — is false, never a throw.
 */
export async function verifyPlaidWebhook(
  rawBody: string,
  verificationJwt: string | null,
): Promise<boolean> {
  if (verificationJwt === null || verificationJwt === "") return false;
  try {
    const header = decodeProtectedHeader(verificationJwt);
    if (header.alg !== "ES256" || typeof header.kid !== "string") return false;
    let jwk = verificationKeys.get(header.kid);
    if (jwk === undefined) {
      const response = await getPlaidClient().webhookVerificationKeyGet({
        key_id: header.kid,
      });
      jwk = response.data.key as JWK;
      verificationKeys.set(header.kid, jwk);
    }
    const { payload } = await jwtVerify(verificationJwt, await importJWK(jwk, "ES256"), {
      algorithms: ["ES256"],
      // Plaid signs webhooks at send time; a stale token is a replay.
      maxTokenAge: "5 minutes",
    });
    const claimed = payload.request_body_sha256;
    if (typeof claimed !== "string") return false;
    const actual = createHash("sha256").update(rawBody, "utf8").digest("hex");
    const a = Buffer.from(actual, "utf8");
    const b = Buffer.from(claimed, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
