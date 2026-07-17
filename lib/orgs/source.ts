/**
 * "From where" for the audit trail: condense a request's network origin into
 * one short human string, e.g. `"203.0.113.9 · Chrome on macOS"`.
 *
 * Deliberately coarse — the audit log is a compliance record, not analytics.
 * The IP answers "from where"; the client family only helps a reviewer tell
 * a laptop session from a phone. Full user-agent strings are noise and never
 * stored. Pure, so the parsing is unit-testable; reading actual request
 * headers happens in `server.ts`.
 */

/** Ordered sniffing — first match wins (Edge before Chrome, Chrome before Safari). */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(?:e|A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/CriOS\//, "Chrome"],
  [/Chrome\//, "Chrome"],
  [/FxiOS\//, "Firefox"],
  [/Firefox\//, "Firefox"],
  [/Safari\//, "Safari"],
  [/curl\//, "curl"],
];

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  // iOS before macOS: iPad UAs can claim "like Mac OS X".
  [/iPhone|iPad|iPod/, "iOS"],
  [/Android/, "Android"],
  [/Macintosh|Mac OS X/, "macOS"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

function match(ua: string, table: readonly (readonly [RegExp, string])[]): string | null {
  for (const [pattern, label] of table) {
    if (pattern.test(ua)) return label;
  }
  return null;
}

/** `"Chrome on macOS"`, `"Safari"`, `"iOS"`, or null when nothing is recognizable. */
export function describeClient(userAgent: string | null): string | null {
  if (userAgent === null || userAgent.trim() === "") return null;
  const browser = match(userAgent, BROWSERS);
  const system = match(userAgent, SYSTEMS);
  if (browser !== null && system !== null) return `${browser} on ${system}`;
  return browser ?? system;
}

/**
 * The first (client) address of a comma-separated `x-forwarded-for` chain,
 * or null when the header is missing/blank.
 */
export function clientIp(forwardedFor: string | null): string | null {
  if (forwardedFor === null) return null;
  const first = forwardedFor.split(",")[0].trim();
  return first === "" ? null : first;
}

/** Compose the stored `source` string. Null when nothing is known. */
export function describeSource(
  forwardedFor: string | null,
  userAgent: string | null,
): string | null {
  const ip = clientIp(forwardedFor);
  const client = describeClient(userAgent);
  if (ip !== null && client !== null) return `${ip} · ${client}`;
  return ip ?? client;
}
