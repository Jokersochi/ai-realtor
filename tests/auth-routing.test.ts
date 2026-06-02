import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as authCallback } from "@/app/auth/callback/route";
import { middleware } from "@/middleware";

const { createServerClientMock, exchangeCodeForSessionMock, getUserMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
  exchangeCodeForSessionMock: vi.fn(),
  getUserMock: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

const originalEnv = { ...process.env };

function request(path: string, cookie?: string) {
  return new NextRequest(`https://app.test${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

describe("auth middleware routing", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    getUserMock.mockResolvedValue({ data: { user: null } });
    createServerClientMock.mockReturnValue({ auth: { getUser: getUserMock } });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("skips Supabase session lookup for public requests without a session cookie", async () => {
    const response = await middleware(request("/login"));

    expect(response.status).toBe(200);
    expect(createServerClientMock).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBeNull();
  });

  it("redirects unauthenticated protected requests to login with the requested path", async () => {
    const response = await middleware(request("/dashboard"));

    expect(createServerClientMock).toHaveBeenCalledOnce();
    expect(getUserMock).toHaveBeenCalledOnce();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?next=%2Fdashboard");
  });

  it("redirects authenticated login requests to the dashboard", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "owner-1" } } });

    const response = await middleware(request("/login", "sb-test-auth-token=present"));

    expect(createServerClientMock).toHaveBeenCalledOnce();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/dashboard");
  });
});

describe("auth callback route", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    exchangeCodeForSessionMock.mockResolvedValue({ data: { session: { access_token: "token" } }, error: null });
    createServerClientMock.mockReturnValue({ auth: { exchangeCodeForSession: exchangeCodeForSessionMock } });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("exchanges the magic-link code before redirecting to the requested app path", async () => {
    const response = await authCallback(request("/auth/callback?code=auth-code&next=/leads"));

    expect(createServerClientMock).toHaveBeenCalledOnce();
    expect(exchangeCodeForSessionMock).toHaveBeenCalledWith("auth-code");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/leads");
  });

  it("redirects missing-code callbacks back to login without touching Supabase", async () => {
    const response = await authCallback(request("/auth/callback"));

    expect(createServerClientMock).not.toHaveBeenCalled();
    expect(exchangeCodeForSessionMock).not.toHaveBeenCalled();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?error=no_code");
  });
});
