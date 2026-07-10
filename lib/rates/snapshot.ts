/**
 * Checked-in fallback data: a real response bundle captured from FRED and
 * Treasury (see snapshot.json's `capturedAt`). Used whenever an upstream is
 * unreachable or `FRED_API_KEY` is absent, so the app works fully without
 * any credentials — payloads built from it are flagged `source: "snapshot"`.
 */

import { snapshotSchema } from "./schemas";
import type { RatesData } from "./types";
import snapshotJson from "./snapshot.json";

export interface Snapshot {
  /** When the snapshot's data was actually fetched from the upstreams. */
  readonly capturedAt: string;
  readonly data: RatesData;
}

let cached: Snapshot | undefined;

/** Load and validate snapshot.json (validated once per process). */
export function loadSnapshot(): Snapshot {
  if (cached === undefined) {
    const { capturedAt, ...data } = snapshotSchema.parse(snapshotJson);
    cached = { capturedAt, data };
  }
  return cached;
}
