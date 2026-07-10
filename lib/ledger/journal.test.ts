import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ACCOUNTS,
  ACCOUNT_IDS,
  INTERNAL_ACCOUNT_IDS,
  deriveBalances,
  isAccountId,
  isInternalAccountId,
} from "./accounts";
import {
  entriesBalance,
  journalEntry,
  simpleEntry,
  totalCredits,
  totalDebits,
} from "./journal";
import type { JournalEntry } from "./types";

const base = {
  id: "je:test:1",
  date: "2026-03-02",
  postedAt: "2026-03-02T15:00:00.000Z",
  description: "test entry",
};

describe("chart of accounts", () => {
  it("has the four internal accounts, each debit-normal assets", () => {
    expect(INTERNAL_ACCOUNT_IDS).toEqual(["operating", "payroll", "treasury", "mmf"]);
    for (const id of INTERNAL_ACCOUNT_IDS) {
      expect(ACCOUNTS[id].internal).toBe(true);
      expect(ACCOUNTS[id].normalBalance).toBe("debit");
      expect(ACCOUNTS[id].displayName).not.toHaveLength(0);
    }
  });

  it("classifies ids", () => {
    expect(isAccountId("operating")).toBe(true);
    expect(isAccountId("ext:revenue")).toBe(true);
    expect(isAccountId("checking")).toBe(false);
    expect(isInternalAccountId("operating")).toBe(true);
    expect(isInternalAccountId("ext:revenue")).toBe(false);
    expect(isInternalAccountId("nope")).toBe(false);
  });
});

describe("journalEntry", () => {
  it("builds a balanced, frozen entry", () => {
    const entry = journalEntry({
      ...base,
      lines: [
        { accountId: "operating", direction: "debit", amountCents: 100n },
        { accountId: "ext:revenue", direction: "credit", amountCents: 100n },
      ],
    });
    expect(totalDebits(entry)).toBe(100n);
    expect(totalCredits(entry)).toBe(100n);
    expect(Object.isFrozen(entry)).toBe(true);
    expect(Object.isFrozen(entry.lines)).toBe(true);
    expect(Object.isFrozen(entry.lines[0])).toBe(true);
  });

  it("supports multi-line entries as long as they balance", () => {
    const entry = journalEntry({
      ...base,
      lines: [
        { accountId: "operating", direction: "debit", amountCents: 150_000_000n },
        { accountId: "treasury", direction: "credit", amountCents: 148_500_000n },
        { accountId: "ext:interest", direction: "credit", amountCents: 1_500_000n },
      ],
    });
    expect(totalDebits(entry)).toBe(totalCredits(entry));
  });

  it("rejects unbalanced entries", () => {
    expect(() =>
      journalEntry({
        ...base,
        lines: [
          { accountId: "operating", direction: "debit", amountCents: 100n },
          { accountId: "ext:revenue", direction: "credit", amountCents: 99n },
        ],
      }),
    ).toThrow(/does not balance/);
  });

  it("rejects fewer than two lines", () => {
    expect(() =>
      journalEntry({
        ...base,
        lines: [{ accountId: "operating", direction: "debit", amountCents: 100n }],
      }),
    ).toThrow(/at least two lines/);
  });

  it("rejects zero and negative amounts — direction carries the sign", () => {
    for (const amountCents of [0n, -100n]) {
      expect(() =>
        journalEntry({
          ...base,
          lines: [
            { accountId: "operating", direction: "debit", amountCents },
            { accountId: "ext:revenue", direction: "credit", amountCents },
          ],
        }),
      ).toThrow(/must be positive/);
    }
  });

  it("rejects unknown accounts", () => {
    expect(() =>
      journalEntry({
        ...base,
        lines: [
          { accountId: "slush-fund", direction: "debit", amountCents: 100n },
          { accountId: "ext:revenue", direction: "credit", amountCents: 100n },
        ],
      }),
    ).toThrow(/unknown account/);
  });
});

describe("simpleEntry", () => {
  it("is a two-line debit/credit pair", () => {
    const entry = simpleEntry({
      ...base,
      debit: "payroll",
      credit: "operating",
      amountCents: 38_200_000n,
    });
    expect(entry.lines).toEqual([
      { accountId: "payroll", direction: "debit", amountCents: 38_200_000n },
      { accountId: "operating", direction: "credit", amountCents: 38_200_000n },
    ]);
  });
});

describe("deriveBalances", () => {
  it("starts every account at zero", () => {
    const balances = deriveBalances([]);
    for (const id of ACCOUNT_IDS) {
      expect(balances[id]).toBe(0n);
    }
  });

  it("increases on the normal side, decreases on the other", () => {
    const entries = [
      simpleEntry({
        ...base,
        id: "je:test:1",
        debit: "operating",
        credit: "ext:equity",
        amountCents: 1_000n,
      }),
      simpleEntry({
        ...base,
        id: "je:test:2",
        debit: "ext:vendors",
        credit: "operating",
        amountCents: 300n,
      }),
    ];
    const balances = deriveBalances(entries);
    expect(balances.operating).toBe(700n);
    expect(balances["ext:equity"]).toBe(1_000n);
    expect(balances["ext:vendors"]).toBe(300n);
  });

  it("property: any set of two-line entries balances and reconciles", () => {
    const lineArb = fc.record({
      debit: fc.constantFrom(...ACCOUNT_IDS),
      credit: fc.constantFrom(...ACCOUNT_IDS),
      amountCents: fc.bigInt({ min: 1n, max: 10n ** 12n }),
    });
    fc.assert(
      fc.property(fc.array(lineArb, { maxLength: 50 }), (specs) => {
        const entries: JournalEntry[] = specs.map((spec, i) =>
          simpleEntry({
            ...base,
            id: `je:prop:${i}`,
            debit: spec.debit,
            credit: spec.credit,
            amountCents: spec.amountCents,
          }),
        );
        expect(entriesBalance(entries)).toBe(true);
        // Debit-normal balances minus credit-normal balances always nets to
        // zero — the accounting identity, restated over derived balances.
        const balances = deriveBalances(entries);
        let net = 0n;
        for (const id of ACCOUNT_IDS) {
          net += ACCOUNTS[id].normalBalance === "debit" ? balances[id] : -balances[id];
        }
        expect(net).toBe(0n);
      }),
    );
  });
});
