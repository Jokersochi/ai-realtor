import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptDlqPayload, encryptDlqPayload } from "@/lib/dlq-crypto";

describe("DLQ encryption", () => {
  it("round-trips replay payloads with AES-256-GCM without plaintext leakage", () => {
    const key = randomBytes(32).toString("base64");
    const payload = {
      target_path: "/api/leads/inbound",
      body: { name: "Sensitive Name", phone: "+79991234567", message: "private message" },
    };

    const encrypted = encryptDlqPayload(payload, key);
    expect(encrypted).toMatchObject({ v: 1, alg: "aes-256-gcm" });
    expect(JSON.stringify(encrypted)).not.toContain("Sensitive Name");
    expect(JSON.stringify(encrypted)).not.toContain("+79991234567");
    expect(JSON.stringify(encrypted)).not.toContain("private message");
    expect(decryptDlqPayload(encrypted, key)).toEqual(payload);
  });

  it("rejects invalid key material", () => {
    expect(() => encryptDlqPayload({ ok: true }, "too-short")).toThrow(/32_bytes/);
  });

  it("fails authentication with a different encryption key", () => {
    const firstKey = randomBytes(32).toString("base64");
    const secondKey = randomBytes(32).toString("base64");
    const encrypted = encryptDlqPayload({ ok: true }, firstKey);
    expect(() => decryptDlqPayload(encrypted, secondKey)).toThrow();
  });
});
