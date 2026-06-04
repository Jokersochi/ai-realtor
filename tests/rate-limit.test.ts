import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

async function importRateLimiter(options: {
  configured?: boolean;
  rpc?: ReturnType<typeof vi.fn>;
} = {}) {
  vi.resetModules();
  vi.doMock("@/lib/supabase-server", () => ({
    isSupabaseConfigured: () => options.configured ?? false,
    serviceClient: () => ({
      rpc: options.rpc ?? vi.fn(),
    }),
  }));

  return import("@/lib/rate-limit");
}

describe("rate limiting", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetModules();
    vi.doUnmock("@/lib/supabase-server");
  });

  it("enforces memory limits within the window and resets after the window expires", async () => {
    process.env.RATE_LIMIT_BACKEND = "memory";
    const { checkRateLimit } = await importRateLimiter();

    await expect(checkRateLimit("inbound:1.2.3.4", 2, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:1.2.3.4", 2, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:1.2.3.4", 2, 60_000)).resolves.toEqual({ ok: false, retryAfter: 60 });

    vi.advanceTimersByTime(60_001);

    await expect(checkRateLimit("inbound:1.2.3.4", 2, 60_000)).resolves.toEqual({ ok: true });
  });

  it("keeps memory buckets isolated per key", async () => {
    process.env.RATE_LIMIT_BACKEND = "memory";
    const { checkRateLimit } = await importRateLimiter();

    await expect(checkRateLimit("ai-classify:1.2.3.4", 1, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("ai-classify:5.6.7.8", 1, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("ai-classify:1.2.3.4", 1, 60_000)).resolves.toEqual({ ok: false, retryAfter: 60 });
  });

  it("maps persistent backend allow and deny responses", async () => {
    delete process.env.RATE_LIMIT_BACKEND;
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: { ok: true }, error: null })
      .mockResolvedValueOnce({ data: { ok: false, retry_after: 42 }, error: null });
    const { checkRateLimit } = await importRateLimiter({ configured: true, rpc });

    await expect(checkRateLimit("inbound:1.2.3.4", 120, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:1.2.3.4", 120, 60_000)).resolves.toEqual({ ok: false, retryAfter: 42 });
    expect(rpc).toHaveBeenCalledWith("consume_rate_limit", {
      p_key: "inbound:1.2.3.4",
      p_limit: 120,
      p_window_seconds: 60,
    });
  });

  it("fails closed when the persistent backend errors and fail-closed is enabled", async () => {
    process.env.RATE_LIMIT_FAIL_CLOSED = "true";
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error("database unavailable") });
    const { checkRateLimit } = await importRateLimiter({ configured: true, rpc });

    await expect(checkRateLimit("ai-reply:1.2.3.4", 40, 60_000)).resolves.toEqual({ ok: false, retryAfter: 60 });
  });

  it("falls back to memory limiting when the persistent backend errors and fail-closed is disabled", async () => {
    delete process.env.RATE_LIMIT_FAIL_CLOSED;
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error("database unavailable") });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { checkRateLimit } = await importRateLimiter({ configured: true, rpc });

    await expect(checkRateLimit("ai-reply:1.2.3.4", 1, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("ai-reply:1.2.3.4", 1, 60_000)).resolves.toEqual({ ok: false, retryAfter: 60 });
  });
});
