import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { middleware } from "../apps/web/middleware";

const supabaseMocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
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

function configureSupabase() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
}

describe("auth middleware routing", () => {
  beforeEach(() => {
    configureSupabase();
    supabaseMocks.getUser.mockResolvedValue({ data: { user: null } });
    supabaseMocks.createServerClient.mockReturnValue({
      auth: {
        getUser: supabaseMocks.getUser,
      },
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("redirects unauthenticated protected routes to login with the original path", async () => {
    const response = await middleware(request("/leads/lead-123"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?next=%2Fleads%2Flead-123");
    expect(supabaseMocks.createServerClient).toHaveBeenCalledOnce();
    expect(supabaseMocks.getUser).toHaveBeenCalledOnce();
  });

  it("does not create a Supabase client for public non-root routes without a session cookie", async () => {
    const response = await middleware(request("/login"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(supabaseMocks.createServerClient).not.toHaveBeenCalled();
    expect(supabaseMocks.getUser).not.toHaveBeenCalled();
  });

  it("redirects authenticated login visits to the dashboard", async () => {
    supabaseMocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });

    const response = await middleware(request("/login", "sb-access-token=present"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/dashboard");
    expect(supabaseMocks.createServerClient).toHaveBeenCalledOnce();
    expect(supabaseMocks.getUser).toHaveBeenCalledOnce();
  });

  it("routes root visits by authentication state", async () => {
    const unauthenticated = await middleware(request("/"));
    expect(unauthenticated.headers.get("location")).toBe("https://app.test/login");

    supabaseMocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });

    const authenticated = await middleware(request("/", "sb-access-token=present"));
    expect(authenticated.headers.get("location")).toBe("https://app.test/dashboard");
  });

  it("fails open when Supabase environment variables are missing", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;

    const response = await middleware(request("/dashboard"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(supabaseMocks.createServerClient).not.toHaveBeenCalled();
  });
});
