import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as authCallback } from "@/app/auth/callback/route";
import { middleware } from "@/middleware";

const originalEnv = { ...process.env };

const supabaseMocks = vi.hoisted(() => {
  const getUser = vi.fn();
  const exchangeCodeForSession = vi.fn();

  return {
    createServerClient: vi.fn(() => ({
      auth: {
        getUser,
        exchangeCodeForSession,
      },
    })),
    exchangeCodeForSession,
    getUser,
  };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: supabaseMocks.createServerClient,
}));

function request(path: string, cookie?: string) {
  return new NextRequest(`https://app.test${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

describe("auth middleware routing", () => {
  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://supabase.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    };
    supabaseMocks.getUser.mockResolvedValue({ data: { user: null } });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("does not call Supabase for public non-root routes without a session cookie", async () => {
    const response = await middleware(request("/login"));

    expect(response.headers.get("location")).toBeNull();
    expect(supabaseMocks.createServerClient).not.toHaveBeenCalled();
  });

  it("redirects protected routes to login with the original path as next", async () => {
    const response = await middleware(request("/leads/lead_123"));

    expect(response.headers.get("location")).toBe("https://app.test/login?next=%2Fleads%2Flead_123");
    expect(supabaseMocks.getUser).toHaveBeenCalledOnce();
  });

  it("redirects authenticated login requests to the dashboard", async () => {
    supabaseMocks.getUser.mockResolvedValue({ data: { user: { id: "owner_1" } } });

    const response = await middleware(request("/login", "sb-test-auth-token=token"));

    expect(response.headers.get("location")).toBe("https://app.test/dashboard");
  });

  it("routes the root page based on authentication state", async () => {
    const anonymousResponse = await middleware(request("/"));
    expect(anonymousResponse.headers.get("location")).toBe("https://app.test/login");

    supabaseMocks.getUser.mockResolvedValue({ data: { user: { id: "owner_1" } } });
    const authenticatedResponse = await middleware(request("/", "sb-test-auth-token=token"));

    expect(authenticatedResponse.headers.get("location")).toBe("https://app.test/dashboard");
  });
});

describe("auth callback routing", () => {
  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://supabase.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("exchanges the magic-link code before redirecting to the requested page", async () => {
    const response = await authCallback(request("/auth/callback?code=magic-code&next=/viewings"));

    expect(supabaseMocks.exchangeCodeForSession).toHaveBeenCalledWith("magic-code");
    expect(response.headers.get("location")).toBe("https://app.test/viewings");
  });

  it("redirects to login with an error when the callback has no code", async () => {
    const response = await authCallback(request("/auth/callback"));

    expect(response.headers.get("location")).toBe("https://app.test/login?error=no_code");
    expect(supabaseMocks.createServerClient).not.toHaveBeenCalled();
  });
});
