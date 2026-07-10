"use client";

/**
 * The pretend backend between a click and the ledger.
 *
 * Every workflow action (submit, approve, reject) rides through
 * `commitOverNetwork`: the UI shows the hoped-for state optimistically while
 * the simulated request is in flight, and the ledger mutation runs **only
 * after the request succeeds**. Rollback is therefore the absence of a
 * commit, never a compensating write — a failed request provably leaves the
 * ledger exactly as it was, which is what keeps the books balanced under
 * chaos mode.
 *
 * Chaos mode (`?chaos=1`) fails {@link CHAOS_FAILURE_RATE} of requests so
 * the rollback path can be demonstrated honestly instead of taken on faith.
 */

export const CHAOS_FAILURE_RATE = 0.2;

/** Simulated request round-trip — long enough to see the optimistic state. */
const DEFAULT_DELAY_MS = 650;

export interface SimulatedNetworkOptions {
  /** When true, `CHAOS_FAILURE_RATE` of requests fail after the delay. */
  readonly chaos: boolean;
  /** Randomness source; injectable so tests are deterministic. */
  readonly rng?: () => number;
  /** Round-trip latency; injectable so tests don't wait. */
  readonly delayMs?: number;
}

export type NetworkCommit<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

/**
 * Run `mutate` as if it had to survive a network round-trip. Resolves with
 * the mutation's value, or — after the same latency — with a failure and the
 * mutation never having run.
 */
export async function commitOverNetwork<T>(
  mutate: () => T,
  options: SimulatedNetworkOptions,
): Promise<NetworkCommit<T>> {
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS;
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  const rng = options.rng ?? Math.random;
  if (options.chaos && rng() < CHAOS_FAILURE_RATE) {
    return {
      ok: false,
      message: "The simulated bank connection dropped (chaos mode). Nothing was recorded — try again.",
    };
  }
  return { ok: true, value: mutate() };
}

/** True when the current URL carries the hidden `?chaos=1` demo flag. */
export function chaosEnabled(search: string): boolean {
  return new URLSearchParams(search).get("chaos") === "1";
}
