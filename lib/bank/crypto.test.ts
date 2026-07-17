import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  decryptToken,
  encryptToken,
  parseTokenKey,
  TOKEN_KEY_BYTES,
  TokenCryptoError,
} from "./crypto";

const KEY = randomBytes(TOKEN_KEY_BYTES);

describe("parseTokenKey", () => {
  it("accepts a base64-encoded 32-byte key", () => {
    const key = randomBytes(TOKEN_KEY_BYTES);
    expect(parseTokenKey(key.toString("base64")).equals(key)).toBe(true);
  });

  it("rejects keys of the wrong length", () => {
    expect(() => parseTokenKey(randomBytes(16).toString("base64"))).toThrow(
      TokenCryptoError,
    );
    expect(() => parseTokenKey("")).toThrow(TokenCryptoError);
  });
});

describe("encryptToken / decryptToken", () => {
  it("round-trips any token", () => {
    fc.assert(
      fc.property(fc.string(), (token) => {
        expect(decryptToken(encryptToken(token, KEY), KEY)).toBe(token);
      }),
    );
  });

  it("round-trips a realistic Plaid token", () => {
    const token = "access-sandbox-8ab976e6-64bc-4b38-98f7-731e7a349970";
    const ciphertext = encryptToken(token, KEY);
    expect(decryptToken(ciphertext, KEY)).toBe(token);
  });

  it("produces versioned ciphertext that never contains the plaintext", () => {
    const token = "access-sandbox-super-secret";
    const ciphertext = encryptToken(token, KEY);
    expect(ciphertext.startsWith("v1:")).toBe(true);
    expect(ciphertext).not.toContain(token);
    expect(ciphertext.split(":")).toHaveLength(4);
  });

  it("uses a fresh IV per call — equal inputs, different ciphertexts", () => {
    expect(encryptToken("same", KEY)).not.toBe(encryptToken("same", KEY));
  });

  it("rejects a wrong key", () => {
    const ciphertext = encryptToken("token", KEY);
    expect(() => decryptToken(ciphertext, randomBytes(TOKEN_KEY_BYTES))).toThrow(
      TokenCryptoError,
    );
  });

  it("rejects tampered ciphertext (GCM authentication)", () => {
    const ciphertext = encryptToken("token", KEY);
    const parts = ciphertext.split(":");
    const data = Buffer.from(parts[3], "base64");
    data[0] ^= 0xff;
    const tampered = [parts[0], parts[1], parts[2], data.toString("base64")].join(":");
    expect(() => decryptToken(tampered, KEY)).toThrow(TokenCryptoError);
  });

  it("rejects malformed and unversioned inputs", () => {
    for (const bad of ["", "v1:", "v2:a:b:c", "not-ciphertext", "v1:a:b"]) {
      expect(() => decryptToken(bad, KEY)).toThrow(TokenCryptoError);
    }
  });

  it("never echoes the ciphertext or plaintext in error messages", () => {
    const ciphertext = encryptToken("access-sandbox-secret", KEY);
    try {
      decryptToken(ciphertext, randomBytes(TOKEN_KEY_BYTES));
      expect.unreachable();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain("access-sandbox-secret");
      expect(message).not.toContain(ciphertext.split(":")[3]);
    }
  });
});
