import { describe, expect, it } from "vitest";
import {
  hashIdempotencyRequest,
  readIdempotencyKey,
  viewingCancelIdempotencyKey,
  viewingCompleteIdempotencyKey,
  viewingCreateIdempotencyKey,
} from "@/lib/idempotency";

describe("automation idempotency", () => {
  it("requires a safe Idempotency-Key", () => {
    expect(readIdempotencyKey(new Request("https://example.test"))).toEqual({
      ok: false,
      code: "idempotency_key_required",
    });

    expect(
      readIdempotencyKey(
        new Request("https://example.test", {
          headers: { "Idempotency-Key": "bad key with spaces" },
        }),
      ),
    ).toEqual({ ok: false, code: "idempotency_key_invalid" });

    expect(
      readIdempotencyKey(
        new Request("https://example.test", {
          headers: { "Idempotency-Key": "viewing:lead-1:2026-08-16T10:00:00.000Z" },
        }),
      ),
    ).toEqual({ ok: true, key: "viewing:lead-1:2026-08-16T10:00:00.000Z" });
  });

  it("hashes equivalent objects deterministically regardless of key order", () => {
    const first = hashIdempotencyRequest("test", {
      b: 2,
      a: 1,
      nested: { y: undefined, x: "ok" },
    });
    const second = hashIdempotencyRequest("test", {
      nested: { x: "ok", y: undefined },
      a: 1,
      b: 2,
    });

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).toBe(second);
  });

  it("changes the request hash when the business payload changes", () => {
    expect(hashIdempotencyRequest("viewing.complete", { id: "v1", no_show: false })).not.toBe(
      hashIdempotencyRequest("viewing.complete", { id: "v1", no_show: true }),
    );
  });

  it("builds the canonical viewing business keys from issue #35", () => {
    expect(viewingCreateIdempotencyKey("lead-1", "2026-08-16T10:00:00.000Z")).toBe(
      "viewing:lead-1:2026-08-16T10:00:00.000Z",
    );
    expect(viewingCancelIdempotencyKey("viewing-1")).toBe("viewing:viewing-1:cancel");
    expect(viewingCompleteIdempotencyKey("viewing-1", true)).toBe("viewing:viewing-1:complete:true");
    expect(viewingCompleteIdempotencyKey("viewing-1", false)).toBe("viewing:viewing-1:complete:false");
  });
});
