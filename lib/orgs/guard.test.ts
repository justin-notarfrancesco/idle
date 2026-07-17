import { describe, expect, it, vi } from "vitest";
import type { LedgerBackend } from "@/lib/ledger";
import { guardLedger } from "./guard";

function fakeBackend(): LedgerBackend {
  return {
    getSnapshot: vi.fn(async () => ({
      entries: [],
      auditLog: [],
      transfers: {},
      positions: [],
    })),
    getBalances: vi.fn(async () => ({}) as never),
    createTransfer: vi.fn(async () => ({ ok: true }) as never),
    advanceTransfer: vi.fn(async () => ({ ok: true }) as never),
  };
}

describe("guardLedger", () => {
  it("passes owners and admins through untouched", () => {
    const backend = fakeBackend();
    expect(guardLedger(backend, "owner")).toBe(backend);
    expect(guardLedger(backend, "admin")).toBe(backend);
  });

  it("viewers keep the full read surface", async () => {
    const backend = fakeBackend();
    const guarded = guardLedger(backend, "viewer");
    await guarded.getSnapshot();
    await guarded.getBalances();
    expect(backend.getSnapshot).toHaveBeenCalledOnce();
    expect(backend.getBalances).toHaveBeenCalledOnce();
  });

  it("viewers get typed forbidden errors from every mutation — the backend is never reached", async () => {
    const backend = fakeBackend();
    const guarded = guardLedger(backend, "viewer");

    const created = await guarded.createTransfer({
      fromAccountId: "operating",
      toAccountId: "treasury",
      amountCents: 1000n,
      memo: "no",
    });
    const advanced = await guarded.advanceTransfer("tr:1", "submit");

    for (const result of [created, advanced]) {
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toEqual({ code: "forbidden", role: "viewer" });
      }
    }
    expect(backend.createTransfer).not.toHaveBeenCalled();
    expect(backend.advanceTransfer).not.toHaveBeenCalled();
  });
});
