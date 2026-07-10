/**
 * Journal entry construction — the only way entries enter the ledger.
 *
 * Every constructor invariant here is a programmer-error guard, so violations
 * throw rather than returning typed errors (domain errors — a user attempting
 * an illegal transfer transition — live in transfers.ts). An entry that made
 * it past `journalEntry` is balanced by construction: total debits equal
 * total credits, every amount is positive, every account exists.
 */

import { isAccountId } from "./accounts";
import type { JournalEntry, JournalLine, LineDirection } from "./types";

export interface JournalLineInput {
  readonly accountId: string;
  readonly direction: LineDirection;
  readonly amountCents: bigint;
}

export interface JournalEntryInput {
  readonly id: string;
  /** Effective date, ISO `YYYY-MM-DD`. */
  readonly date: string;
  /** Instant recorded, ISO 8601. */
  readonly postedAt: string;
  readonly description: string;
  readonly lines: readonly JournalLineInput[];
}

function sumDirection(
  lines: readonly JournalLineInput[],
  direction: LineDirection,
): bigint {
  return lines.reduce(
    (sum, line) => (line.direction === direction ? sum + line.amountCents : sum),
    0n,
  );
}

export function totalDebits(entry: JournalEntry): bigint {
  return sumDirection(entry.lines, "debit");
}

export function totalCredits(entry: JournalEntry): bigint {
  return sumDirection(entry.lines, "credit");
}

/** True when total debits equal total credits across all `entries`. */
export function entriesBalance(entries: readonly JournalEntry[]): boolean {
  let debits = 0n;
  let credits = 0n;
  for (const entry of entries) {
    debits += totalDebits(entry);
    credits += totalCredits(entry);
  }
  return debits === credits;
}

/** Validate and freeze a journal entry. Throws on any invariant violation. */
export function journalEntry(input: JournalEntryInput): JournalEntry {
  if (input.lines.length < 2) {
    throw new RangeError(
      `Journal entry ${input.id} needs at least two lines, got ${input.lines.length}`,
    );
  }
  const lines: JournalLine[] = input.lines.map((line) => {
    if (!isAccountId(line.accountId)) {
      throw new RangeError(
        `Journal entry ${input.id} references unknown account ${JSON.stringify(line.accountId)}`,
      );
    }
    if (line.amountCents <= 0n) {
      throw new RangeError(
        `Journal entry ${input.id} has a non-positive ${line.direction} of ${line.amountCents} cents on ${line.accountId} — direction carries the sign, amounts must be positive`,
      );
    }
    return Object.freeze({
      accountId: line.accountId,
      direction: line.direction,
      amountCents: line.amountCents,
    });
  });
  const debits = sumDirection(lines, "debit");
  const credits = sumDirection(lines, "credit");
  if (debits !== credits) {
    throw new RangeError(
      `Journal entry ${input.id} does not balance: debits ${debits} ≠ credits ${credits}`,
    );
  }
  return Object.freeze({
    id: input.id,
    date: input.date,
    postedAt: input.postedAt,
    description: input.description,
    lines: Object.freeze(lines),
  });
}

/**
 * The common two-line case: move `amountCents` by debiting one account and
 * crediting another.
 */
export function simpleEntry(
  input: Omit<JournalEntryInput, "lines"> & {
    readonly debit: string;
    readonly credit: string;
    readonly amountCents: bigint;
  },
): JournalEntry {
  const { debit, credit, amountCents, ...rest } = input;
  return journalEntry({
    ...rest,
    lines: [
      { accountId: debit, direction: "debit", amountCents },
      { accountId: credit, direction: "credit", amountCents },
    ],
  });
}
