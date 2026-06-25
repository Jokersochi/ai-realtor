import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

async function importFreshRateLimiter() {
  vi.resetModules();
  return import("@/lib/rate-limit");
}

async function importRateLimiterWithPersistentBackend(
  rpc: (name: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>,
) {
  vi.resetModules();
  vi.doMock("@/lib/supabase-server", () => ({
    isSupabaseConfigured: () => true,
    serviceClient: () => ({ rpc }),
  }));

  return import("@/lib/rate-limit");
}

describe("rate limiting", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetModules();
    vi.unmock("@/lib/supabase-server");
  });

  it("enforces in-memory request limits within a fixed window", async () => {
    process.env.RATE_LIMIT_BACKEND = "memory";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-25T10:00:00.000Z"));
    const { checkRateLimit } = await importFreshRateLimiter();

    await expect(checkRateLimit("memory:lead-inbound", 2, 1_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("memory:lead-inbound", 2, 1_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("memory:lead-inbound", 2, 1_000)).resolves.toEqual({ ok: false, retryAfter: 1 });

    vi.advanceTimersByTime(1_001);

    await expect(checkRateLimit("memory:lead-inbound", 2, 1_000)).resolves.toEqual({ ok: true });
  });

  it("returns the persistent backend retry interval when Supabase denies a request", async () => {
    const rpc = vi.fn(async () => ({ data: { ok: false, retry_after: 42 }, error: null }));
    const { checkRateLimit } = await importRateLimiterWithPersistentBackend(rpc);

    await expect(checkRateLimit("inbound:203.0.113.10", 120, 60_000)).resolves.toEqual({
      ok: false,
      retryAfter: 42,
    });
    expect(rpc).toHaveBeenCalledWith("consume_rate_limit", {
      p_key: "inbound:203.0.113.10",
      p_limit: 120,
      p_window_seconds: 60,
    });
  });

  it("fails closed when the persistent backend errors and fail-closed mode is enabled", async () => {
    process.env.RATE_LIMIT_FAIL_CLOSED = "true";
    const rpc = vi.fn(async () => {
      throw new Error("database unavailable");
    });
    const { checkRateLimit } = await importRateLimiterWithPersistentBackend(rpc);

    await expect(checkRateLimit("inbound:203.0.113.10", 120, 30_000)).resolves.toEqual({
      ok: false,
      retryAfter: 30,
    });
  });

  it("falls back to in-memory limiting when the persistent backend errors and fail-closed mode is disabled", async () => {
    delete process.env.RATE_LIMIT_FAIL_CLOSED;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const rpc = vi.fn(async () => {
      throw new Error("database unavailable");
    });
    const { checkRateLimit } = await importRateLimiterWithPersistentBackend(rpc);

    await expect(checkRateLimit("inbound:203.0.113.10", 1, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:203.0.113.10", 1, 60_000)).resolves.toEqual({
      ok: false,
      retryAfter: 60,
    });
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});
