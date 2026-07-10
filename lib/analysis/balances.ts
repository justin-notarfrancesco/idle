/**
 * Daily balance series for one account, derived from the journal the same
 * way `deriveBalances` folds totals — a line in the account's normal
 * direction increases the balance. Gaps between entry dates carry the last
 * balance forward, so the series is dense from the first entry date through
 * `through` (or the last entry date, whichever is later) and can be summed
 * day-by-day by the opportunity-cost math.
 */

import { ACCOUNTS } from "@/lib/ledger";
import type { AccountId, JournalEntry } from "@/lib/ledger";
import { addDays } from "@/lib/ledger/calendar";
import type { DailyBalance } from "./opportunity-cost";

/**
 * End-of-day balances of `accountId` for every date from the first journal
 * entry through `through` (defaults to the last entry's date). Returns an
 * empty series for an empty journal.
 */
export function dailyAccountBalances(
  entries: readonly JournalEntry[],
  accountId: AccountId,
  through?: string,
): DailyBalance[] {
  if (entries.length === 0) return [];
  const normal = ACCOUNTS[accountId].normalBalance;
  const deltaByDate = new Map<string, bigint>();
  for (const entry of entries) {
    for (const line of entry.lines) {
      if (line.accountId !== accountId) continue;
      const delta = line.direction === normal ? line.amountCents : -line.amountCents;
      deltaByDate.set(entry.date, (deltaByDate.get(entry.date) ?? 0n) + delta);
    }
  }
  if (deltaByDate.size === 0) return [];
  const dates = [...deltaByDate.keys()].sort();
  const first = dates[0];
  const last = through !== undefined && through > dates[dates.length - 1] ? through : dates[dates.length - 1];

  const series: DailyBalance[] = [];
  let running = 0n;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    running += deltaByDate.get(d) ?? 0n;
    series.push({ date: d, cents: running });
  }
  return series;
}
