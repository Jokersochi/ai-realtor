import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../apps/web/middleware";

const getUser = vi.hoisted(() => vi.fn());
const createServerClient = vi.hoisted(() => vi.fn(() => ({ auth: { getUser } })));

vi.mock("@supabase/ssr", () => ({
  createServerClient,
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
    createServerClient.mockClear();
    getUser.mockReset();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("skips Supabase session lookup for unprotected pages without a session cookie", async () => {
    const response = await middleware(request("/public-page"));

    expect(createServerClient).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBeNull();
  });

  it("redirects unauthenticated protected requests to login with the original path", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    const response = await middleware(request("/dashboard"));

    expect(createServerClient).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?next=%2Fdashboard");
  });

  it("redirects authenticated login requests to the dashboard", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });

    const response = await middleware(request("/login", "sb-test-auth-token=token"));

    expect(createServerClient).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/dashboard");
  });

  it("routes the root page by session state", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    const anonymousResponse = await middleware(request("/"));

    expect(anonymousResponse.headers.get("location")).toBe("https://app.test/login");

    getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });

    const authenticatedResponse = await middleware(request("/", "sb-test-auth-token=token"));

    expect(authenticatedResponse.headers.get("location")).toBe("https://app.test/dashboard");
  });
});
