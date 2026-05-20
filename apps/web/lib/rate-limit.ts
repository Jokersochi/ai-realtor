import { isSupabaseConfigured, serviceClient } from "./supabase-server";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

export async function checkRateLimit(key: string, limit = 60, windowMs = 60_000): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  if (process.env.RATE_LIMIT_BACKEND !== "memory" && isSupabaseConfigured()) {
    try {
      const { data, error } = await serviceClient().rpc("consume_rate_limit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: Math.ceil(windowMs / 1000),
      });
      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      if (row?.ok === true) return { ok: true };
      return { ok: false, retryAfter: Number(row?.retry_after ?? Math.ceil(windowMs / 1000)) };
    } catch (error) {
      if (process.env.RATE_LIMIT_FAIL_CLOSED === "true") {
        return { ok: false, retryAfter: Math.ceil(windowMs / 1000) };
      }
      console.error("[rate-limit] persistent backend failed; using in-memory fallback", error);
    }
  }

  return checkMemoryRateLimit(key, limit, windowMs);
}

function checkMemoryRateLimit(key: string, limit = 60, windowMs = 60_000): { ok: true } | { ok: false; retryAfter: number } {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }

  if (bucket.count >= limit) {
    return { ok: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }

  bucket.count += 1;
  return { ok: true };
}
