import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

async function importRateLimit(options?: {
  isSupabaseConfigured?: boolean;
  rpc?: ReturnType<typeof vi.fn>;
}) {
  vi.resetModules();
  vi.doMock("@/lib/supabase-server", () => ({
    isSupabaseConfigured: () => options?.isSupabaseConfigured ?? false,
    serviceClient: () => ({
      rpc: options?.rpc ?? vi.fn(),
    }),
  }));

  return import("@/lib/rate-limit");
}

describe("rate limiting", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.doUnmock("@/lib/supabase-server");
    process.env = { ...originalEnv };
  });

  it("blocks the first in-memory request over the configured limit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-26T10:00:00.000Z"));
    process.env.RATE_LIMIT_BACKEND = "memory";
    const { checkRateLimit } = await importRateLimit();

    await expect(checkRateLimit("buyer:42", 2, 1_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("buyer:42", 2, 1_000)).resolves.toEqual({ ok: true });

    await expect(checkRateLimit("buyer:42", 2, 1_000)).resolves.toEqual({ ok: false, retryAfter: 1 });
  });

  it("starts a fresh in-memory window after the reset time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-26T10:00:00.000Z"));
    process.env.RATE_LIMIT_BACKEND = "memory";
    const { checkRateLimit } = await importRateLimit();

    await checkRateLimit("buyer:99", 1, 1_000);
    await expect(checkRateLimit("buyer:99", 1, 1_000)).resolves.toEqual({ ok: false, retryAfter: 1 });

    vi.advanceTimersByTime(1_000);

    await expect(checkRateLimit("buyer:99", 1, 1_000)).resolves.toEqual({ ok: true });
  });

  it("uses the persistent backend retry window when the database denies a request", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: false, retry_after: 17 }, error: null });
    const { checkRateLimit } = await importRateLimit({ isSupabaseConfigured: true, rpc });

    await expect(checkRateLimit("ip:203.0.113.5", 10, 60_000)).resolves.toEqual({ ok: false, retryAfter: 17 });
    expect(rpc).toHaveBeenCalledWith("consume_rate_limit", {
      p_key: "ip:203.0.113.5",
      p_limit: 10,
      p_window_seconds: 60,
    });
  });

  it("falls back to memory when the persistent backend fails open by default", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-26T10:00:00.000Z"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const rpc = vi.fn().mockRejectedValue(new Error("database unavailable"));
    const { checkRateLimit } = await importRateLimit({ isSupabaseConfigured: true, rpc });

    await expect(checkRateLimit("ip:198.51.100.7", 1, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("ip:198.51.100.7", 1, 60_000)).resolves.toEqual({ ok: false, retryAfter: 60 });
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it("fails closed when configured and the persistent backend is unavailable", async () => {
    process.env.RATE_LIMIT_FAIL_CLOSED = "true";
    const rpc = vi.fn().mockRejectedValue(new Error("database unavailable"));
    const { checkRateLimit } = await importRateLimit({ isSupabaseConfigured: true, rpc });

    await expect(checkRateLimit("ip:192.0.2.9", 10, 90_000)).resolves.toEqual({ ok: false, retryAfter: 90 });
  });
});
