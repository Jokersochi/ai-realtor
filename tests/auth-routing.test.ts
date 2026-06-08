import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getUser = vi.fn();
const exchangeCodeForSession = vi.fn();
const createServerClient = vi.fn(() => ({
  auth: {
    getUser,
    exchangeCodeForSession,
  },
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient,
}));

const originalEnv = { ...process.env };

function request(url: string, cookie?: string) {
  return new NextRequest(url, {
    headers: cookie ? { cookie } : {},
  });
}

describe("auth middleware routing", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("redirects unauthenticated protected pages to login with the requested path", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    getUser.mockResolvedValue({ data: { user: null } });
    const { middleware } = await import("@/middleware");

    const response = await middleware(request("https://app.test/leads/lead-123?tab=messages"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?tab=messages&next=%2Fleads%2Flead-123");
    expect(getUser).toHaveBeenCalledOnce();
  });

  it("does not call Supabase for public pages without a session cookie", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    const { middleware } = await import("@/middleware");

    const response = await middleware(request("https://app.test/marketing"));

    expect(response.status).toBe(200);
    expect(createServerClient).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });

  it("redirects authenticated login and root requests to the dashboard", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const { middleware } = await import("@/middleware");

    const loginResponse = await middleware(request("https://app.test/login", "sb-project-auth-token=token"));
    const rootResponse = await middleware(request("https://app.test/", "sb-project-auth-token=token"));

    expect(loginResponse.status).toBe(307);
    expect(loginResponse.headers.get("location")).toBe("https://app.test/dashboard");
    expect(rootResponse.status).toBe(307);
    expect(rootResponse.headers.get("location")).toBe("https://app.test/dashboard");
    expect(getUser).toHaveBeenCalledTimes(2);
  });
});

describe("auth callback routing", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("exchanges a magic-link code and redirects to the requested internal path", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    const { GET } = await import("@/app/auth/callback/route");

    const response = await GET(request("https://app.test/auth/callback?code=abc123&next=/leads/lead-123"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/leads/lead-123");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc123");
  });

  it("redirects missing-code callbacks back to login with an error", async () => {
    const { GET } = await import("@/app/auth/callback/route");

    const response = await GET(request("https://app.test/auth/callback"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?error=no_code");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });
});
