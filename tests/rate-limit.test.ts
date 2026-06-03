import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { isSupabaseConfiguredMock, rpcMock } = vi.hoisted(() => ({
  isSupabaseConfiguredMock: vi.fn(),
  rpcMock: vi.fn(),
}));

vi.mock("@/lib/supabase-server", () => ({
  isSupabaseConfigured: isSupabaseConfiguredMock,
  serviceClient: () => ({ rpc: rpcMock }),
}));

const originalEnv = { ...process.env };

describe("rate limiting", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    process.env = { ...originalEnv };
    isSupabaseConfiguredMock.mockReset();
    isSupabaseConfiguredMock.mockReturnValue(false);
    rpcMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("rejects requests after the in-memory bucket reaches its limit", async () => {
    process.env.RATE_LIMIT_BACKEND = "memory";
    const { checkRateLimit } = await import("@/lib/rate-limit");
    const key = "memory:limit:test";

    await expect(checkRateLimit(key, 2, 10_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit(key, 2, 10_000)).resolves.toEqual({ ok: true });

    await expect(checkRateLimit(key, 2, 10_000)).resolves.toEqual({ ok: false, retryAfter: 10 });
  });

  it("uses the Supabase RPC backend when configured", async () => {
    isSupabaseConfiguredMock.mockReturnValue(true);
    rpcMock.mockResolvedValue({ data: { ok: false, retry_after: 7 }, error: null });
    const { checkRateLimit } = await import("@/lib/rate-limit");

    await expect(checkRateLimit("ai-reply:1.2.3.4", 40, 60_000)).resolves.toEqual({
      ok: false,
      retryAfter: 7,
    });
    expect(rpcMock).toHaveBeenCalledWith("consume_rate_limit", {
      p_key: "ai-reply:1.2.3.4",
      p_limit: 40,
      p_window_seconds: 60,
    });
  });

  it("fails closed when the persistent backend errors and fail-closed is enabled", async () => {
    process.env.RATE_LIMIT_FAIL_CLOSED = "true";
    isSupabaseConfiguredMock.mockReturnValue(true);
    rpcMock.mockResolvedValue({ data: null, error: new Error("database unavailable") });
    const { checkRateLimit } = await import("@/lib/rate-limit");

    await expect(checkRateLimit("inbound:unknown", 120, 30_000)).resolves.toEqual({
      ok: false,
      retryAfter: 30,
    });
  });

  it("falls back to memory when the persistent backend errors and fail-closed is disabled", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    isSupabaseConfiguredMock.mockReturnValue(true);
    rpcMock.mockResolvedValue({ data: null, error: new Error("database unavailable") });
    const { checkRateLimit } = await import("@/lib/rate-limit");

    await expect(checkRateLimit("inbound:fallback", 1, 60_000)).resolves.toEqual({ ok: true });
    await expect(checkRateLimit("inbound:fallback", 1, 60_000)).resolves.toEqual({
      ok: false,
      retryAfter: 60,
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[rate-limit] persistent backend failed; using in-memory fallback",
      expect.any(Error),
    );
  });
});
