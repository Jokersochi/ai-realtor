import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as authCallbackGET } from "@/app/auth/callback/route";
import { middleware } from "@/middleware";

const supabaseMocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: supabaseMocks.createServerClient,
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
    supabaseMocks.getUser.mockResolvedValue({ data: { user: null } });
    supabaseMocks.createServerClient.mockReturnValue({
      auth: {
        getUser: supabaseMocks.getUser,
      },
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetAllMocks();
  });

  it("does not create a Supabase client for login requests without a session cookie", async () => {
    const response = await middleware(request("/login"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(supabaseMocks.createServerClient).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated protected pages to login with the requested path", async () => {
    supabaseMocks.getUser.mockResolvedValue({ data: { user: null } });

    const response = await middleware(request("/dashboard?tab=leads"));

    const location = new URL(response.headers.get("location")!);
    expect(response.status).toBe(307);
    expect(location.origin).toBe("https://app.test");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/dashboard");
  });

  it("redirects authenticated users away from login to the dashboard", async () => {
    supabaseMocks.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });

    const response = await middleware(request("/login?next=/properties", "sb-test=token"));

    const location = new URL(response.headers.get("location")!);
    expect(response.status).toBe(307);
    expect(location.origin).toBe("https://app.test");
    expect(location.pathname).toBe("/dashboard");
    expect(location.search).toBe("");
  });
});

describe("auth callback route", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    supabaseMocks.exchangeCodeForSession.mockResolvedValue({ data: { session: {} }, error: null });
    supabaseMocks.createServerClient.mockReturnValue({
      auth: {
        exchangeCodeForSession: supabaseMocks.exchangeCodeForSession,
      },
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetAllMocks();
  });

  it("exchanges the magic-link code before redirecting to the requested owner path", async () => {
    const response = await authCallbackGET(request("/auth/callback?code=auth-code&next=/properties"));

    expect(supabaseMocks.exchangeCodeForSession).toHaveBeenCalledWith("auth-code");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/properties");
  });

  it("redirects to login with an error when the callback has no code", async () => {
    const response = await authCallbackGET(request("/auth/callback?next=/properties"));

    expect(supabaseMocks.createServerClient).not.toHaveBeenCalled();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?error=no_code");
  });
});
