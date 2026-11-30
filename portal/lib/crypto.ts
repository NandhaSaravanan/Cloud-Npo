import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { requireEnv } from "@/lib/env";

// AES-256-GCM. Key: 32 bytes, base64 in GITHUB_TOKEN_KEY.
// Stored format: ciphertext = base64(encrypted || 16-byte auth tag), iv = base64(12-byte nonce).

function key(): Buffer {
  const k = Buffer.from(requireEnv("GITHUB_TOKEN_KEY"), "base64");
  if (k.length !== 32) throw new Error("GITHUB_TOKEN_KEY must be 32 bytes, base64-encoded");
  return k;
}

export function encryptSecret(plaintext: string): { ciphertext: string; iv: string } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ciphertext: Buffer.concat([enc, tag]).toString("base64"), iv: iv.toString("base64") };
}

export function decryptSecret(ciphertext: string, iv: string): string {
  const raw = Buffer.from(ciphertext, "base64");
  const tag = raw.subarray(raw.length - 16);
  const enc = raw.subarray(0, raw.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}
