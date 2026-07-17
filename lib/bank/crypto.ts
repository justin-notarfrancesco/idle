/**
 * Token encryption at rest — AES-256-GCM over Plaid access tokens.
 *
 * Environment-free on purpose (the same rule as `lib/db/client.ts`): callers
 * own the key. The app entry (`lib/bank/plaid.ts`) reads it from
 * `PLAID_TOKEN_ENC_KEY`; the unit tests make their own. That keeps every
 * property of this module — roundtrip, tamper rejection, wrong-key rejection
 * — testable without an environment.
 *
 * Ciphertext format (all fields base64, versioned so a future key or
 * algorithm rotation can coexist with old rows):
 *
 *     v1:<iv>:<auth tag>:<ciphertext>
 *
 * GCM authenticates as well as encrypts: a flipped bit anywhere in the
 * stored string fails decryption outright rather than yielding a corrupt
 * token. Decryption failures throw {@link TokenCryptoError} with a fixed
 * message — deliberately carrying neither the ciphertext nor the plaintext,
 * so no error path can leak a token into a log.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256 key length, bytes. */
export const TOKEN_KEY_BYTES = 32;

/** GCM's standard 96-bit IV. */
const IV_BYTES = 12;

const VERSION = "v1";

export class TokenCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenCryptoError";
  }
}

/**
 * Parse a base64-encoded 32-byte key (the shape `PLAID_TOKEN_ENC_KEY`
 * holds — generate one with `openssl rand -base64 32`).
 */
export function parseTokenKey(base64: string): Buffer {
  let key: Buffer;
  try {
    key = Buffer.from(base64, "base64");
  } catch {
    throw new TokenCryptoError("Token key is not valid base64");
  }
  if (key.length !== TOKEN_KEY_BYTES) {
    throw new TokenCryptoError(
      `Token key must be ${TOKEN_KEY_BYTES} bytes, got ${key.length}`,
    );
  }
  return key;
}

/** Encrypt a token for storage. Every call uses a fresh random IV. */
export function encryptToken(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64"),
    tag.toString("base64"),
    data.toString("base64"),
  ].join(":");
}

/**
 * Decrypt a stored token. Throws {@link TokenCryptoError} — with a fixed,
 * token-free message — on any malformed, tampered, or wrong-key input.
 */
export function decryptToken(ciphertext: string, key: Buffer): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new TokenCryptoError("Unrecognized token ciphertext format");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  try {
    const iv = Buffer.from(ivB64, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    // One failure mode outward: never echo inputs, never distinguish
    // wrong-key from tampered — both are "this ciphertext cannot be read".
    throw new TokenCryptoError("Token ciphertext failed authentication");
  }
}
