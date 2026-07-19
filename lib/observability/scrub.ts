/**
 * PII scrubbing for structured logs — pure functions, no environment.
 *
 * The rule the logger enforces: nothing that identifies a person or
 * unlocks an account may reach stdout. Two layers, belt and suspenders:
 *
 * 1. **Key-based redaction** — a field whose name says "secret" (token,
 *    password, email, cookie, …) is replaced wholesale, whatever its value.
 * 2. **Pattern-based redaction** — every string value is swept for things
 *    that look like emails, bearer/API tokens, JWTs, connection strings,
 *    and long digit runs (account numbers), regardless of the key it
 *    arrived under.
 *
 * This is the same posture as the Plaid layer (ADR-13): errors are reduced
 * to codes before logging because upstream errors embed credentials. The
 * scrubber is the last line, not a license to log carelessly.
 */

const REDACTED = "[redacted]";

/** Field names that are redacted wholesale, wherever they appear. */
const SENSITIVE_KEY = new RegExp(
  [
    "token",
    "secret",
    "password",
    "credential",
    "authorization",
    "cookie",
    "session",
    "api[-_]?key",
    "email",
    "phone",
    "ssn",
    "account[-_]?number",
    "ciphertext",
  ].join("|"),
  "i",
);

/**
 * Value patterns swept from every string, in order: connection strings
 * before emails (the email pattern would otherwise claim `user:pass@host`
 * and leave the path behind), broad shapes after specific ones.
 */
const SENSITIVE_PATTERNS: readonly RegExp[] = [
  // Connection strings with credentials (postgres://user:pass@host/db, redis://…).
  /\b\w+:\/\/[^\s/@]+:[^\s@]+@[^\s]+/g,
  // Email addresses.
  /[^\s@"'<>]+@[^\s@"'<>]+\.[A-Za-z]{2,}/g,
  // JWTs (three base64url segments) — Clerk sessions, Plaid verification.
  /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g,
  // Stripe keys and secrets (sk_/pk_/rk_/whsec_), test or live.
  /\b(?:sk|pk|rk)_(?:test|live)_[\w]+/g,
  /\bwhsec_[\w]+/g,
  // Plaid tokens: access-sandbox-…, public-production-…, link-….
  /\b(?:access|public|link)-(?:sandbox|development|production)-[\w-]+/g,
  // Bearer headers.
  /\bBearer\s+[\w.~+/-]+=*/gi,
  // Bank/card numbers: nine-plus consecutive digits (never legitimate in a
  // log — ids are UUIDs, money is formatted, timestamps are ISO), or three
  // to four separator-joined groups of four (card formatting). ISO dates
  // (4-2-2) match neither.
  /\d{9,}/g,
  /\b\d{4}(?:[ -]\d{4}){2,3}\b/g,
];

/** Sweep one string for sensitive-looking substrings. */
export function scrubString(value: string): string {
  let out = value;
  for (const pattern of SENSITIVE_PATTERNS) {
    out = out.replace(pattern, REDACTED);
  }
  return out;
}

const MAX_DEPTH = 6;

/**
 * Scrub an arbitrary value into something safe to serialize: sensitive keys
 * redacted, strings swept, Errors reduced to name/message/scrubbed stack,
 * depth capped so cyclic or huge payloads can't blow up a log line.
 */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return scrubString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubString(value.message),
      stack: value.stack === undefined ? undefined : scrubString(value.stack),
    };
  }
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) {
    return value.map((entry) => scrubValue(entry, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? REDACTED : scrubValue(entry, depth + 1);
    }
    return out;
  }
  // Functions, symbols — nothing loggable.
  return String(value);
}
