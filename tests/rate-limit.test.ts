import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

async function importRateLimitWithBackend({
  configured,
  rpc,
}: {
  configured: boolean;
  rpc?: ReturnType<typeof vi.fn>;
}) {
  vi.resetModules();
  vi.doMock("@/lib/supabase-server", () => ({
    isSupabaseConfigured: () => configured,
    serviceClient: () => ({ rpc }),
  }));

  return import("@/lib/rate-limit");
}

describe("rate limiting", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.doUnmock("@/lib/supabase-server");
    vi.resetModules();
  });

  it("limits repeated requests within the in-memory window", async () => {
    process.env.RATE_LIMIT_BACKEND = "memory";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-28T00:00:00.000Z"));

    const { checkRateLimit } = await importRateLimitWithBackend({ configured: false });

    await expect(checkRateLimit("inbound:buyer-1", 2, 10_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:buyer-1", 2, 10_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:buyer-1", 2, 10_000)).resolves.toEqual({
      ok: false,
      retryAfter: 10,
    });
  });

  it("resets the in-memory bucket after the window expires", async () => {
    process.env.RATE_LIMIT_BACKEND = "memory";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-28T00:00:00.000Z"));

    const { checkRateLimit } = await importRateLimitWithBackend({ configured: false });

    await expect(checkRateLimit("ai:lead-1", 1, 1_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("ai:lead-1", 1, 1_000)).resolves.toMatchObject({ ok: false });

    vi.setSystemTime(new Date("2026-05-28T00:00:01.001Z"));

    await expect(checkRateLimit("ai:lead-1", 1, 1_000)).resolves.toEqual({ ok: true });
  });

  it("uses the persistent backend response when Supabase rate limiting is configured", async () => {
    const rpc = vi.fn(async () => ({
      data: { ok: false, retry_after: 12 },
      error: null,
    }));
    const { checkRateLimit } = await importRateLimitWithBackend({ configured: true, rpc });

    await expect(checkRateLimit("inbound:192.0.2.1", 3, 10_000)).resolves.toEqual({
      ok: false,
      retryAfter: 12,
    });
    expect(rpc).toHaveBeenCalledWith("consume_rate_limit", {
      p_key: "inbound:192.0.2.1",
      p_limit: 3,
      p_window_seconds: 10,
    });
  });

  it("fails closed when the persistent backend errors and fail-closed mode is enabled", async () => {
    process.env.RATE_LIMIT_FAIL_CLOSED = "true";
    const rpc = vi.fn(async () => ({
      data: null,
      error: new Error("database unavailable"),
    }));
    const { checkRateLimit } = await importRateLimitWithBackend({ configured: true, rpc });

    await expect(checkRateLimit("inbound:192.0.2.2", 5, 30_000)).resolves.toEqual({
      ok: false,
      retryAfter: 30,
    });
  });

  it("falls back to the in-memory bucket when the persistent backend errors by default", async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: new Error("database unavailable"),
    }));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { checkRateLimit } = await importRateLimitWithBackend({ configured: true, rpc });

    await expect(checkRateLimit("inbound:192.0.2.3", 1, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:192.0.2.3", 1, 60_000)).resolves.toMatchObject({
      ok: false,
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[rate-limit] persistent backend failed; using in-memory fallback",
      expect.any(Error),
    );
  });
});
