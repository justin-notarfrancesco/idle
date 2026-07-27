"use server";

/**
 * Bank-connection server actions — the workspace's write path to Plaid.
 * Like every server action they are untrusted entry points: each
 * re-authenticates, re-reads membership, and checks
 * `can(role, "manage_bank_connections")` (or `view`, for refresh) before
 * doing anything.
 *
 * Scope discipline: these actions read balances and transactions. Nothing
 * here — or anywhere — can move money through a connected account; the
 * transfer workflow exists only in the demo until a licensed partner ships
 * (docs/compliance.md). Access tokens are encrypted before they touch the
 * database and never logged; failures surface as sentences, never as raw
 * Plaid errors (which carry credentials).
 */

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { CountryCode, Products } from "plaid";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  checkRateLimit,
  logEvent,
  rateLimitMessage,
  type RateLimitRule,
} from "@/lib/observability";
import { can } from "@/lib/orgs/roles";
import { requireIdentity } from "@/lib/orgs/server";
import { getMembership } from "@/lib/orgs/service";
import { decryptToken, encryptToken } from "./crypto";
import { getPlaidClient, isBankDataConfigured, tokenEncryptionKey } from "./plaid";
import {
  findItemByPlaidId,
  listBankItems,
  markBankItemStatus,
  recordBankItem,
} from "./service";
import { applyLifecycleAction, syncBankItem, syncOrgBankData } from "./server";
import { plaidErrorCode } from "./webhook";

export type BankActionResult<T = null> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

function err<T>(error: string): BankActionResult<T> {
  return { ok: false, error };
}

function ok<T>(value: T): BankActionResult<T> {
  return { ok: true, value };
}

type Identity = NonNullable<Awaited<ReturnType<typeof requireIdentity>>>;

/**
 * Resolve the caller iff they hold `permission` in the org and haven't
 * exhausted the action's rate budget. Every Plaid-touching action spends
 * against a per-user limit (ADR-14) — Plaid calls draw on Plaid's own
 * quotas, so a runaway client mustn't be able to drain them.
 */
async function requireBankRole(
  orgId: string,
  permission: "manage_bank_connections" | "view",
  rule: RateLimitRule,
): Promise<{ ok: true; user: Identity } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(orgId).success) {
    return { ok: false, error: "Unknown organization." };
  }
  const user = await requireIdentity();
  if (user === null) return { ok: false, error: "Sign in first." };
  const membership = await getMembership(getDb(), orgId, user.userId);
  if (membership === null || !can(membership.role, permission)) {
    return {
      ok: false,
      error:
        permission === "view"
          ? "You're not a member of this organization."
          : "Only owners and admins can manage bank connections.",
    };
  }
  const limit = await checkRateLimit(rule, user.userId);
  if (!limit.ok) {
    return { ok: false, error: rateLimitMessage(limit.retryAfterSeconds) };
  }
  return { ok: true, user };
}

async function webhookUrl(): Promise<string | undefined> {
  const configured = process.env.PLAID_WEBHOOK_URL;
  if (configured !== undefined && configured !== "") return configured;
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  if (host === null || host.startsWith("localhost") || host.startsWith("127.")) {
    // Plaid can't call localhost; sandbox works fine without a webhook.
    return undefined;
  }
  const proto = headerStore.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}/api/webhooks/plaid`;
}

function refreshWorkspace(): void {
  revalidatePath("/app");
  revalidatePath("/app/treasury");
  revalidatePath("/app/activity");
}

/**
 * Create a Plaid Link token — the client-side Link flow's entry ticket.
 * With `itemId`, the token opens Link in update mode to repair that item's
 * `login_required` connection.
 */
export async function createBankLinkTokenAction(
  orgId: string,
  itemId?: string,
): Promise<BankActionResult<{ linkToken: string }>> {
  const caller = await requireBankRole(orgId, "manage_bank_connections", "bank_link");
  if (!caller.ok) return err(caller.error);
  if (!isBankDataConfigured()) {
    return err("Bank connections aren't configured in this environment yet.");
  }
  try {
    const plaid = getPlaidClient();
    const base = {
      user: { client_user_id: caller.user.userId },
      client_name: "Idle",
      language: "en",
      country_codes: [CountryCode.Us],
      webhook: await webhookUrl(),
    };
    if (itemId !== undefined) {
      const items = await listBankItems(getDb(), orgId);
      const item = items.find((i) => i.id === itemId);
      if (item === undefined) return err("That connection no longer exists.");
      if (item.status === "revoked") {
        return err(
          "That connection was revoked — connect the institution again instead.",
        );
      }
      const ciphertext = (await findItemByPlaidId(getDb(), item.plaidItemId))
        ?.accessTokenCiphertext;
      if (ciphertext === undefined || ciphertext === "") {
        return err("That connection no longer exists.");
      }
      const response = await plaid.linkTokenCreate({
        ...base,
        access_token: decryptToken(ciphertext, tokenEncryptionKey()),
      });
      return ok({ linkToken: response.data.link_token });
    }
    const response = await plaid.linkTokenCreate({
      ...base,
      products: [Products.Transactions],
      // Enough history for the trailing-year yield-lost window.
      transactions: { days_requested: 730 },
    });
    return ok({ linkToken: response.data.link_token });
  } catch (error) {
    logEvent("error", "plaid_link_token_failed", { code: plaidErrorCode(error) });
    return err("Couldn't reach Plaid — try again.");
  }
}

const exchangeInput = z.object({
  orgId: z.uuid(),
  publicToken: z.string().min(1),
  institutionId: z.string().max(100).nullable(),
  institutionName: z.string().max(200).nullable(),
});

/**
 * Complete a Link flow: exchange the public token, encrypt the access token,
 * record the item and its accounts, and run the first sync. The institution
 * name comes from Link metadata and is display-only.
 */
export async function exchangeBankPublicTokenAction(
  input: z.infer<typeof exchangeInput>,
): Promise<BankActionResult> {
  const parsed = exchangeInput.safeParse(input);
  if (!parsed.success) return err("That connection attempt looked malformed.");
  const { orgId, publicToken, institutionId, institutionName } = parsed.data;
  const caller = await requireBankRole(orgId, "manage_bank_connections", "bank_mutate");
  if (!caller.ok) return err(caller.error);
  if (!isBankDataConfigured()) {
    return err("Bank connections aren't configured in this environment yet.");
  }

  const name = institutionName?.trim() || "Bank";
  try {
    const plaid = getPlaidClient();
    const exchange = await plaid.itemPublicTokenExchange({
      public_token: publicToken,
    });
    const accessToken = exchange.data.access_token;
    const accounts = await plaid.accountsBalanceGet({ access_token: accessToken });

    const db = getDb();
    const itemId = await recordBankItem(db, {
      orgId,
      plaidItemId: exchange.data.item_id,
      institutionId,
      institutionName: name,
      accessTokenCiphertext: encryptToken(accessToken, tokenEncryptionKey()),
      connectedBy: caller.user.userId,
      actor: {
        label: caller.user.email ?? caller.user.userId,
        source: caller.user.source ?? undefined,
      },
      accounts: accounts.data.accounts.map((account) => ({
        id: account.account_id,
        name: account.name,
        mask: account.mask,
        type: String(account.type),
        subtype: account.subtype === null ? null : String(account.subtype),
      })),
    });
    // First sync lands balances and the initial transaction pull. Balance
    // observations are also applied here so the page shows numbers even if
    // Plaid's transaction backfill is still preparing.
    const item = await findItemByPlaidId(db, exchange.data.item_id);
    if (item !== null) {
      await syncBankItem(
        orgId,
        {
          itemId,
          accessTokenCiphertext: item.accessTokenCiphertext,
          transactionsCursor: null,
        },
        name,
      );
    }
  } catch (error) {
    logEvent("error", "plaid_token_exchange_failed", { code: plaidErrorCode(error) });
    return err("Connecting the account failed — nothing was linked. Try again.");
  }
  refreshWorkspace();
  return ok(null);
}

/** After a successful Link update-mode repair: mark active and resync. */
export async function repairBankItemAction(
  orgId: string,
  itemId: string,
): Promise<BankActionResult> {
  const caller = await requireBankRole(orgId, "manage_bank_connections", "bank_mutate");
  if (!caller.ok) return err(caller.error);
  // Without Plaid there is nothing to repair *against*: the lifecycle write
  // below records a "repaired" audit event attributed to Plaid, and only a
  // real resync earns it.
  if (!isBankDataConfigured()) {
    return err("Bank connections aren't configured in this environment yet.");
  }
  try {
    const items = await listBankItems(getDb(), orgId);
    const item = items.find((i) => i.id === itemId);
    if (item === undefined) return err("That connection no longer exists.");
    await applyLifecycleAction(orgId, itemId, item.institutionName, "repaired");
    const row = await findItemByPlaidId(getDb(), item.plaidItemId);
    if (row !== null && row.status === "active") {
      await syncBankItem(
        orgId,
        {
          itemId,
          accessTokenCiphertext: row.accessTokenCiphertext,
          transactionsCursor: row.transactionsCursor,
        },
        item.institutionName,
      );
    }
  } catch (error) {
    logEvent("error", "plaid_item_repair_failed", { code: plaidErrorCode(error) });
    return err("Couldn't refresh the repaired connection — try again.");
  }
  refreshWorkspace();
  return ok(null);
}

/** Re-pull balances and transactions for every active connection. */
export async function refreshBankDataAction(
  orgId: string,
): Promise<BankActionResult> {
  const caller = await requireBankRole(orgId, "view", "bank_refresh");
  if (!caller.ok) return err(caller.error);
  if (!isBankDataConfigured()) {
    return err("Bank connections aren't configured in this environment yet.");
  }
  try {
    await syncOrgBankData(orgId);
  } catch (error) {
    logEvent("error", "bank_refresh_failed", { code: plaidErrorCode(error) });
    return err("Refreshing bank data failed — try again.");
  }
  refreshWorkspace();
  return ok(null);
}

/**
 * Disconnect a connection: tell Plaid to invalidate the token
 * (`/item/remove`), then wipe the stored ciphertext and stop syncing. The
 * synced history stays until the org deletes it — the connection is what's
 * revoked, not the record of past balances.
 *
 * Deliberately the one bank action with no `isBankDataConfigured` gate.
 * Revocation must stay reachable even when Plaid keys have gone missing
 * from an environment that already holds items: the local wipe is what
 * actually stops the syncing, and a gate here would strand a connection
 * the org has asked to cut. An unreachable Plaid is caught below and the
 * revocation lands regardless.
 */
export async function disconnectBankItemAction(
  orgId: string,
  itemId: string,
): Promise<BankActionResult> {
  const caller = await requireBankRole(orgId, "manage_bank_connections", "bank_mutate");
  if (!caller.ok) return err(caller.error);
  const db = getDb();
  const items = await listBankItems(db, orgId);
  const item = items.find((i) => i.id === itemId);
  if (item === undefined) return err("That connection no longer exists.");
  if (item.status !== "revoked") {
    const row = await findItemByPlaidId(db, item.plaidItemId);
    if (row !== null && row.accessTokenCiphertext !== "") {
      try {
        await getPlaidClient().itemRemove({
          access_token: decryptToken(row.accessTokenCiphertext, tokenEncryptionKey()),
        });
      } catch (error) {
        // A dead token can't be removed twice; anything else still ends in
        // the local revocation below, which is what stops the syncing.
        logEvent("error", "plaid_item_remove_failed", { code: plaidErrorCode(error) });
      }
    }
    await markBankItemStatus(db, {
      orgId,
      itemId,
      status: "revoked",
      actor: {
        label: caller.user.email ?? caller.user.userId,
        source: caller.user.source ?? undefined,
      },
      description: `Disconnected ${item.institutionName} — the connection's token has been discarded`,
    });
  }
  refreshWorkspace();
  return ok(null);
}
