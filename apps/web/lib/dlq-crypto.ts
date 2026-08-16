import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type EncryptedDlqPayload = {
  v: 1;
  alg: "aes-256-gcm";
  iv: string;
  tag: string;
  ciphertext: string;
};

export function encryptDlqPayload(payload: unknown, encodedKey = process.env.DLQ_ENCRYPTION_KEY): EncryptedDlqPayload {
  const key = parseDlqKey(encodedKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    alg: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decryptDlqPayload<T = unknown>(
  payload: EncryptedDlqPayload,
  encodedKey = process.env.DLQ_ENCRYPTION_KEY,
): T {
  if (payload.v !== 1 || payload.alg !== "aes-256-gcm") {
    throw new Error("unsupported_dlq_ciphertext");
  }

  const key = parseDlqKey(encodedKey);
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString("utf8")) as T;
}

function parseDlqKey(encodedKey: string | undefined): Buffer {
  if (!encodedKey) throw new Error("dlq_encryption_key_not_configured");

  const trimmed = encodedKey.trim();
  const key = /^[a-fA-F0-9]{64}$/.test(trimmed)
    ? Buffer.from(trimmed, "hex")
    : Buffer.from(trimmed, "base64");

  if (key.length !== 32) {
    throw new Error("dlq_encryption_key_must_be_32_bytes");
  }
  return key;
}
