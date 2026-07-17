import { z } from "zod";
import { isBankDataConfigured } from "@/lib/bank/plaid";
import {
  applyLifecycleAction,
  resolveWebhookItem,
  syncBankItem,
  verifyPlaidWebhook,
} from "@/lib/bank/server";
import { bankWebhookAction } from "@/lib/bank/webhook";

/**
 * Plaid webhook — how connection lifecycle changes reach Idle without a user
 * in the loop, most importantly **revocation**: when a customer cuts access
 * at their bank or in the Plaid portal, `ITEM: USER_PERMISSION_REVOKED`
 * arrives here and the stored token ciphertext is wiped in response.
 *
 * Every request is verified against Plaid's signed `plaid-verification` JWT
 * (signature, freshness, and body hash) before anything is read from it —
 * the same discipline as the Stripe webhook. What a payload *means* is
 * decided by the pure `bankWebhookAction`, which is where the unit tests
 * live.
 */

const webhookBody = z.looseObject({
  webhook_type: z.string(),
  webhook_code: z.string(),
  item_id: z.string(),
  error: z.looseObject({ error_code: z.string() }).nullish(),
});

export async function POST(request: Request): Promise<Response> {
  if (!isBankDataConfigured()) {
    return new Response("bank data is not configured", { status: 503 });
  }
  const rawBody = await request.text();
  const verified = await verifyPlaidWebhook(
    rawBody,
    request.headers.get("plaid-verification"),
  );
  if (!verified) {
    return new Response("webhook verification failed", { status: 401 });
  }

  let parsed: z.infer<typeof webhookBody>;
  try {
    parsed = webhookBody.parse(JSON.parse(rawBody));
  } catch {
    return new Response("malformed webhook payload", { status: 400 });
  }

  const action = bankWebhookAction(
    parsed.webhook_type,
    parsed.webhook_code,
    parsed.error?.error_code ?? null,
  );
  if (action === "ignore") return Response.json({ received: true });

  const item = await resolveWebhookItem(parsed.item_id);
  if (item === null) {
    // Not ours (or already deleted) — acknowledge so Plaid stops retrying.
    return Response.json({ received: true });
  }

  try {
    if (action === "sync") {
      if (item.status === "active") {
        await syncBankItem(
          item.orgId,
          {
            itemId: item.itemId,
            accessTokenCiphertext: item.accessTokenCiphertext,
            transactionsCursor: item.transactionsCursor,
          },
          item.institutionName,
        );
      }
    } else {
      await applyLifecycleAction(item.orgId, item.itemId, item.institutionName, action);
    }
  } catch (error) {
    // Sanitized upstream (PlaidRequestError) — safe to log, and a 500 asks
    // Plaid to retry later.
    console.error(`Plaid webhook ${parsed.webhook_type}:${parsed.webhook_code} failed`, error);
    return new Response("webhook handling failed", { status: 500 });
  }
  return Response.json({ received: true });
}
