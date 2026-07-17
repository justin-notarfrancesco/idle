# lib/bank — read-only bank connections (Plaid)

Signed-in organizations connect real bank accounts **read-only**: balances
and transactions, nothing else. There is no money movement here and none is
possible — Idle holds no credentials that could initiate a payment, and the
transfer workflow stays demo-only until a licensed partner exists
(docs/compliance.md).

| Module         | Runs where  | Contents                                                        |
| -------------- | ----------- | --------------------------------------------------------------- |
| `analytics.ts` | client-safe | Pure math: Plaid dollars → bigint cents, idle-cash account classification, daily balance reconstruction, burn |
| `webhook.ts`   | client-safe | Pure lifecycle rules: what a webhook / API error means for an item |
| `crypto.ts`    | server (pure) | AES-256-GCM token encryption, environment-free                |
| `plaid.ts`     | server-only | Lazy Plaid client + env (`PLAID_*`), sandbox by default         |
| `service.ts`   | server (env-free) | Database reads/writes, org-scoped, audited under the org row lock |
| `server.ts`    | server-only | Orchestration: sync, lifecycle application, webhook verification |
| `actions.ts`   | server actions | Link token, token exchange, refresh, repair, disconnect      |

## Token discipline

- The Plaid access token is stored **only** as AES-256-GCM ciphertext
  (`PLAID_TOKEN_ENC_KEY`, 32 bytes base64). The DDL enforces that a revoked
  item's ciphertext is wiped.
- The plaintext token exists in memory for the duration of a Plaid call.
  It is never returned, logged, audited, or serialized.
- Plaid request errors are never logged or rethrown raw — they contain the
  request headers (`PLAID-SECRET`) and body (the access token). Only the
  `error_code` survives (`PlaidRequestError`).

## Revocation

Three paths, all converging on `markBankItemStatus(status: "revoked")`,
which wipes the ciphertext, clears balance snapshots, and audits:

1. The user revokes at their bank / Plaid portal → `ITEM:
   USER_PERMISSION_REVOKED` webhook.
2. A routine API call fails with a dead-token error code
   (`actionForPlaidError`).
3. An owner/admin disconnects in the app → `/item/remove`, then the same
   local revocation.

`ITEM_LOGIN_REQUIRED` is softer: the item is marked `login_required`, keeps
its ciphertext, and heals through Link update mode.
