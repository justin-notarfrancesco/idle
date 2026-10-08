import { describe, expect, it } from "vitest";
import { generateSeedData } from "@/lib/ledger";
import type {
  AuditEvent,
  JournalEntry,
  SeedRates,
  Transfer,
} from "@/lib/ledger";
import {
  ACTIVITY_CSV_HEADER,
  AUDIT_LOG_CSV_HEADER,
  activityActors,
  activityCsv,
  auditLogCsv,
  buildActivityRows,
  filterActivity,
  isEmptyFilter,
  type ActivityRow,
} from "./activity";

/** Frozen stand-in for the live rates bundle (same shape as seed.test.ts). */
const RATES: SeedRates = {
  moneyMarketRatePct: "4.28",
  auctions: [
    {
      term: "13-week",
      cusip: "912797KX8",
      asOf: "2026-07-06",
      issueDate: "2026-07-09",
      maturityDate: "2026-10-08",
      highRate: "3.860",
      investmentRate: "3.964",
    },
    {
      term: "26-week",
      cusip: "912797LB5",
      asOf: "2026-07-06",
      issueDate: "2026-07-09",
      maturityDate: "2027-01-07",
      highRate: "3.720",
      investmentRate: "3.867",
    },
  ],
};

const SEED_END = "2026-07-08";

function seeded() {
  return generateSeedData(RATES, { seed: 7, endDate: SEED_END });
}

function entry(input: {
  id: string;
  date: string;
  lines: readonly { accountId: string; direction: "debit" | "credit"; amountCents: bigint }[];
}): JournalEntry {
  return {
    id: input.id,
    date: input.date,
    postedAt: `${input.date}T14:00:00.000Z`,
    description: `entry ${input.id}`,
    lines: input.lines as JournalEntry["lines"],
  };
}

function event(input: Partial<AuditEvent> & { seq: number }): AuditEvent {
  return {
    timestamp: "2026-07-06T14:00:00.000Z",
    actor: "system",
    kind: "demo",
    description: "event",
    ...input,
  };
}

describe("buildActivityRows", () => {
  it("joins every audit event, newest first, and drops none", () => {
    const data = seeded();
    const rows = buildActivityRows(data);
    expect(rows).toHaveLength(data.auditLog.length);
    // Newest first: timestamps never increase, seq breaks ties.
    for (let i = 1; i < rows.length; i++) {
      const [prev, row] = [rows[i - 1], rows[i]];
      expect(row.timestamp <= prev.timestamp).toBe(true);
      if (row.timestamp === prev.timestamp) expect(row.seq).toBeLessThan(prev.seq);
    }
    // Every journal_entry event resolved its entry.
    for (const row of rows) {
      if (row.kind === "journal_entry") expect(row.entry).toBeDefined();
      if (row.kind === "transfer_transition") expect(row.transfer).toBeDefined();
    }
  });

  it("orders by when events happened, not when they were recorded", () => {
    // A catch-up writes the days' activity first, then what came due while
    // away — so a Sep 7 maturity lands in the log after an Oct 5 bill.
    const rows = buildActivityRows({
      auditLog: [
        event({ seq: 0, timestamp: "2026-10-05T14:00:00.000Z", description: "oct 5 bill" }),
        event({ seq: 1, timestamp: "2026-09-07T13:05:00.000Z", description: "sep 7 maturity" }),
        event({ seq: 2, timestamp: "2026-10-05T14:00:00.000Z", description: "oct 5 tie" }),
      ],
      entries: [],
      transfers: {},
    });
    expect(rows.map((row) => row.description)).toEqual([
      "oct 5 tie",
      "oct 5 bill",
      "sep 7 maturity",
    ]);
  });

  it("keeps events whose reference no longer resolves", () => {
    const rows = buildActivityRows({
      auditLog: [
        event({
          seq: 0,
          kind: "journal_entry",
          refId: "je:ghost",
          description: "orphaned",
        }),
      ],
      entries: [],
      transfers: {},
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].entry).toBeUndefined();
    expect(rows[0].accountIds).toEqual([]);

    const transitions = buildActivityRows({
      auditLog: [
        event({
          seq: 0,
          kind: "transfer_transition",
          refId: "tr:ghost",
          description: "orphaned transition",
        }),
      ],
      entries: [],
      transfers: {},
    });
    expect(transitions[0].transfer).toBeUndefined();
    expect(transitions[0].accountIds).toEqual([]);
  });

  it("nets a two-line entry to money in/out on the touched account", () => {
    const rows = buildActivityRows({
      auditLog: [event({ seq: 0, kind: "journal_entry", refId: "je:1" })],
      entries: [
        entry({
          id: "je:1",
          date: "2026-07-06",
          lines: [
            { accountId: "operating", direction: "debit", amountCents: 50_00n },
            { accountId: "ext:revenue", direction: "credit", amountCents: 50_00n },
          ],
        }),
      ],
      transfers: {},
    });
    expect(rows[0].direction).toBe("in");
    expect(rows[0].amountCents).toBe(50_00n);
    expect(rows[0].accountIds).toEqual(["operating"]);
    // The posting date wins over the audit timestamp's date.
    expect(rows[0].date).toBe("2026-07-06");
  });

  it("an entry with no net internal effect carries no amount", () => {
    const rows = buildActivityRows({
      auditLog: [event({ seq: 0, kind: "journal_entry", refId: "je:ext" })],
      entries: [
        entry({
          id: "je:ext",
          date: "2026-07-06",
          lines: [
            { accountId: "ext:vendors", direction: "debit", amountCents: 10_00n },
            { accountId: "ext:revenue", direction: "credit", amountCents: 10_00n },
          ],
        }),
      ],
      transfers: {},
    });
    expect(rows[0].amountCents).toBeUndefined();
    expect(rows[0].direction).toBeUndefined();
    expect(rows[0].accountIds).toEqual([]);
  });

  it("nets an internal move to its destination side", () => {
    const rows = buildActivityRows({
      auditLog: [event({ seq: 0, kind: "journal_entry", refId: "je:2" })],
      entries: [
        entry({
          id: "je:2",
          date: "2026-07-06",
          lines: [
            { accountId: "mmf", direction: "debit", amountCents: 75_00n },
            { accountId: "operating", direction: "credit", amountCents: 75_00n },
          ],
        }),
      ],
      transfers: {},
    });
    expect(rows[0].direction).toBe("internal");
    expect(rows[0].amountCents).toBe(75_00n);
    expect(rows[0].accountIds).toContain("operating");
    expect(rows[0].accountIds).toContain("mmf");
  });
});

describe("filterActivity", () => {
  const data = seeded();
  const rows = buildActivityRows(data);

  it("by account keeps only rows touching it", () => {
    const filtered = filterActivity(rows, { account: "payroll" });
    expect(filtered.length).toBeGreaterThan(0);
    for (const row of filtered) expect(row.accountIds).toContain("payroll");
  });

  it("by actor and kind compose", () => {
    const filtered = filterActivity(rows, {
      actor: "system",
      kind: "journal_entry",
    });
    expect(filtered.length).toBeGreaterThan(0);
    for (const row of filtered) {
      expect(row.actor).toBe("system");
      expect(row.kind).toBe("journal_entry");
    }
  });

  it("by date range is inclusive on both bounds", () => {
    const from = "2026-05-01";
    const to = "2026-05-31";
    const filtered = filterActivity(rows, { from, to });
    expect(filtered.length).toBeGreaterThan(0);
    for (const row of filtered) {
      expect(row.date >= from).toBe(true);
      expect(row.date <= to).toBe(true);
    }
  });

  it("by transfer ref returns its transitions plus its settlement entry", () => {
    const settled = Object.values(data.transfers).find((t) => t.status === "settled");
    expect(settled).toBeDefined();
    const filtered = filterActivity(rows, { ref: (settled as Transfer).id });
    const kinds = new Set(filtered.map((row) => row.kind));
    expect(kinds.has("transfer_transition")).toBe(true);
    expect(kinds.has("journal_entry")).toBe(true);
    for (const row of filtered) {
      const id = (settled as Transfer).id;
      expect(
        row.transfer?.id === id || row.entry?.id.startsWith(`je:${id}:`),
      ).toBe(true);
    }
  });

  it("empty filter is detected and filters nothing", () => {
    expect(isEmptyFilter({})).toBe(true);
    expect(isEmptyFilter({ account: "operating" })).toBe(false);
    expect(filterActivity(rows, {})).toHaveLength(rows.length);
  });
});

describe("activityActors", () => {
  it("returns each actor exactly once", () => {
    const rows = buildActivityRows(seeded());
    const actors = activityActors(rows);
    expect(new Set(actors).size).toBe(actors.length);
    expect(actors).toContain("system");
    expect(actors).toContain("maya@meridianrobotics.dev");
  });
});

describe("activityCsv", () => {
  it("exports one line per journal line so amounts balance", () => {
    const row: ActivityRow = buildActivityRows({
      auditLog: [event({ seq: 3, kind: "journal_entry", refId: "je:9" })],
      entries: [
        entry({
          id: "je:9",
          date: "2026-07-06",
          lines: [
            { accountId: "operating", direction: "debit", amountCents: 1_234_56n },
            { accountId: "ext:equity", direction: "credit", amountCents: 1_234_56n },
          ],
        }),
      ],
      transfers: {},
    })[0];
    const csv = activityCsv([row]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe(ACTIVITY_CSV_HEADER);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("Operating Checking,debit,1234.56");
    expect(lines[2]).toContain("credit,1234.56");
  });

  it("escapes commas and quotes per RFC 4180", () => {
    const rows = buildActivityRows({
      auditLog: [
        event({
          seq: 0,
          actor: "system",
          description: 'Wire from "Andromeda, Capital"',
        }),
      ],
      entries: [],
      transfers: {},
    });
    const csv = activityCsv(rows);
    expect(csv).toContain('"Wire from ""Andromeda, Capital"""');
  });

  it("serializes the whole seeded trail without dropping rows", () => {
    const rows = buildActivityRows(seeded());
    const csv = activityCsv(rows);
    const lineCount = csv.trimEnd().split("\r\n").length;
    // Header + at least one line per row (entries expand to 2-3 lines).
    expect(lineCount).toBeGreaterThan(rows.length);
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});

describe("auditLogCsv", () => {
  it("exports the raw log: one line per event with who/what/when/where", () => {
    const csv = auditLogCsv([
      event({
        seq: 0,
        actor: "maya@example.com",
        kind: "org",
        description: "Organization “Acme” created",
        source: "203.0.113.9 · Chrome on macOS",
      }),
      event({
        seq: 1,
        actor: "maya@example.com",
        kind: "org",
        description: "Invited priya@example.com as viewer",
        refId: "invite:abc",
      }),
    ]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe(AUDIT_LOG_CSV_HEADER);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(
      "0,2026-07-06T14:00:00.000Z,maya@example.com,org,Organization “Acme” created,,203.0.113.9 · Chrome on macOS",
    );
    expect(lines[2]).toBe(
      "1,2026-07-06T14:00:00.000Z,maya@example.com,org,Invited priya@example.com as viewer,invite:abc,",
    );
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("escapes fields per RFC 4180", () => {
    const csv = auditLogCsv([
      event({
        seq: 0,
        actor: 'wire, "ops"',
        description: "a, b",
        source: "10.0.0.1, proxied",
      }),
    ]);
    expect(csv).toContain('"wire, ""ops"""');
    expect(csv).toContain('"a, b"');
    expect(csv).toContain('"10.0.0.1, proxied"');
  });

  it("serializes an empty log to just the header", () => {
    expect(auditLogCsv([])).toBe(`${AUDIT_LOG_CSV_HEADER}\r\n`);
  });
});
