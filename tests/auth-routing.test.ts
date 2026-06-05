import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as authCallback } from "@/app/auth/callback/route";
import { middleware } from "@/middleware";
import { createServerClient } from "@supabase/ssr";

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

const originalEnv = { ...process.env };
const createServerClientMock = vi.mocked(createServerClient);

function request(path: string, init?: RequestInit) {
  return new NextRequest(`https://app.test${path}`, init);
}

function mockSupabase(user: { id: string } | null = null) {
  const client = {
    auth: {
      getUser: vi.fn(async () => ({ data: { user } })),
      exchangeCodeForSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    },
  };
  createServerClientMock.mockReturnValue(client as never);
  return client;
}

describe("auth middleware routing", () => {
  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://supabase.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    };
    createServerClientMock.mockReset();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("redirects protected pages without a user to login with the requested path", async () => {
    mockSupabase(null);

    const response = await middleware(request("/dashboard"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?next=%2Fdashboard");
  });

  it("skips Supabase user lookup for public non-root requests without session cookies", async () => {
    const response = await middleware(request("/status"));

    expect(response.status).toBe(200);
    expect(createServerClientMock).not.toHaveBeenCalled();
  });
});

describe("auth callback route", () => {
  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://supabase.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    };
    createServerClientMock.mockReset();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("exchanges a magic-link code before redirecting to the requested path", async () => {
    const supabase = mockSupabase();

    const response = await authCallback(request("/auth/callback?code=abc123&next=/leads"));

    expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledWith("abc123");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/leads");
  });

  it("redirects missing-code callbacks back to login without creating a Supabase client", async () => {
    const response = await authCallback(request("/auth/callback"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?error=no_code");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });
});
