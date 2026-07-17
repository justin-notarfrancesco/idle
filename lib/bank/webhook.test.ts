import { describe, expect, it } from "vitest";
import {
  actionForPlaidError,
  bankWebhookAction,
  plaidErrorCode,
  PlaidRequestError,
} from "./webhook";

describe("bankWebhookAction", () => {
  it("syncs on transaction updates, current and legacy", () => {
    for (const code of [
      "SYNC_UPDATES_AVAILABLE",
      "INITIAL_UPDATE",
      "HISTORICAL_UPDATE",
      "DEFAULT_UPDATE",
    ]) {
      expect(bankWebhookAction("TRANSACTIONS", code)).toBe("sync");
    }
    expect(bankWebhookAction("TRANSACTIONS", "RECURRING_TRANSACTIONS_UPDATE")).toBe(
      "ignore",
    );
  });

  it("revokes on user permission/account revocation — the token-wipe path", () => {
    expect(bankWebhookAction("ITEM", "USER_PERMISSION_REVOKED")).toBe("revoked");
    expect(bankWebhookAction("ITEM", "USER_ACCOUNT_REVOKED")).toBe("revoked");
  });

  it("asks for a reconnect on login errors and pending expiration", () => {
    expect(bankWebhookAction("ITEM", "ERROR", "ITEM_LOGIN_REQUIRED")).toBe(
      "login_required",
    );
    expect(bankWebhookAction("ITEM", "PENDING_EXPIRATION")).toBe("login_required");
    expect(bankWebhookAction("ITEM", "PENDING_DISCONNECT")).toBe("login_required");
  });

  it("marks repaired when Link fixed the login out of band", () => {
    expect(bankWebhookAction("ITEM", "LOGIN_REPAIRED")).toBe("repaired");
  });

  it("ignores errors that aren't login errors, and unknown signals", () => {
    expect(bankWebhookAction("ITEM", "ERROR", "INSTITUTION_DOWN")).toBe("ignore");
    expect(bankWebhookAction("ITEM", "ERROR", null)).toBe("ignore");
    expect(bankWebhookAction("ITEM", "WEBHOOK_UPDATE_ACKNOWLEDGED")).toBe("ignore");
    expect(bankWebhookAction("AUTH", "AUTOMATICALLY_VERIFIED")).toBe("ignore");
  });
});

describe("actionForPlaidError", () => {
  it("maps dead-token codes to revoked", () => {
    for (const code of ["ITEM_NOT_FOUND", "USER_PERMISSION_REVOKED", "ACCESS_NOT_GRANTED"]) {
      expect(actionForPlaidError(code)).toBe("revoked");
    }
  });

  it("maps a login error to login_required", () => {
    expect(actionForPlaidError("ITEM_LOGIN_REQUIRED")).toBe("login_required");
  });

  it("says nothing about codes that don't concern the connection", () => {
    expect(actionForPlaidError("RATE_LIMIT_EXCEEDED")).toBeNull();
    expect(actionForPlaidError("INTERNAL_SERVER_ERROR")).toBeNull();
    expect(actionForPlaidError(null)).toBeNull();
  });
});

describe("plaidErrorCode", () => {
  it("extracts error_code from an axios-shaped Plaid error", () => {
    const error = {
      response: { data: { error_code: "ITEM_LOGIN_REQUIRED", error_type: "ITEM_ERROR" } },
    };
    expect(plaidErrorCode(error)).toBe("ITEM_LOGIN_REQUIRED");
  });

  it("returns null for anything else", () => {
    expect(plaidErrorCode(new Error("boom"))).toBeNull();
    expect(plaidErrorCode({ response: { data: {} } })).toBeNull();
    expect(plaidErrorCode({ response: { data: { error_code: 42 } } })).toBeNull();
    expect(plaidErrorCode(null)).toBeNull();
    expect(plaidErrorCode("string")).toBeNull();
  });
});

describe("PlaidRequestError", () => {
  it("carries only the code — never the request that produced it", () => {
    const error = new PlaidRequestError("ITEM_LOGIN_REQUIRED");
    expect(error.message).toBe("Plaid request failed (ITEM_LOGIN_REQUIRED)");
    expect(error.code).toBe("ITEM_LOGIN_REQUIRED");
    expect(Object.keys(error)).not.toContain("response");
  });

  it("tolerates an unknown code", () => {
    expect(new PlaidRequestError(null).message).toBe("Plaid request failed");
  });
});
