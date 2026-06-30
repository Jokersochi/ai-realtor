import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/auth/callback/route";
import { middleware } from "@/middleware";

const supabaseMock = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: supabaseMock.createServerClient,
}));

const originalEnv = { ...process.env };

function request(path: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return new NextRequest(`https://app.test${path}`, init);
}

function sessionRequest(path: string) {
  return request(path, {
    headers: {
      cookie: "sb-project-auth-token=present",
    },
  });
}

describe("auth middleware routing", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    supabaseMock.createServerClient.mockReturnValue({
      auth: {
        exchangeCodeForSession: supabaseMock.exchangeCodeForSession,
        getUser: supabaseMock.getUser,
      },
    });
    supabaseMock.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
    supabaseMock.getUser.mockResolvedValue({ data: { user: null } });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("skips Supabase lookup for public non-root requests without a session cookie", async () => {
    const response = await middleware(request("/login"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(supabaseMock.createServerClient).not.toHaveBeenCalled();
    expect(supabaseMock.getUser).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated protected requests to login with the original path", async () => {
    const response = await middleware(request("/leads/lead-123?tab=messages"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?next=%2Fleads%2Flead-123");
    expect(supabaseMock.getUser).toHaveBeenCalledOnce();
  });

  it("redirects authenticated login and root requests to the dashboard", async () => {
    supabaseMock.getUser.mockResolvedValue({ data: { user: { id: "owner-1" } } });

    const loginResponse = await middleware(sessionRequest("/login"));
    const rootResponse = await middleware(sessionRequest("/"));

    expect(loginResponse.headers.get("location")).toBe("https://app.test/dashboard");
    expect(rootResponse.headers.get("location")).toBe("https://app.test/dashboard");
  });

  it("redirects unauthenticated root requests to login", async () => {
    const response = await middleware(request("/"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login");
  });
});

describe("auth callback route", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    supabaseMock.createServerClient.mockReturnValue({
      auth: {
        exchangeCodeForSession: supabaseMock.exchangeCodeForSession,
        getUser: supabaseMock.getUser,
      },
    });
    supabaseMock.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
    supabaseMock.getUser.mockResolvedValue({ data: { user: null } });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("exchanges the magic-link code before returning the next redirect", async () => {
    let resolveExchange: () => void = () => {};
    let isSettled = false;
    supabaseMock.exchangeCodeForSession.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveExchange = resolve;
        }),
    );

    const responsePromise = GET(request("/auth/callback?code=otp-code&next=/leads"));
    responsePromise.then(() => {
      isSettled = true;
    });
    await Promise.resolve();

    expect(isSettled).toBe(false);
    expect(supabaseMock.exchangeCodeForSession).toHaveBeenCalledWith("otp-code");

    resolveExchange();
    const response = await responsePromise;

    expect(isSettled).toBe(true);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/leads");
  });

  it("redirects missing-code callbacks to login with a clear error", async () => {
    const response = await GET(request("/auth/callback"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?error=no_code");
    expect(supabaseMock.createServerClient).not.toHaveBeenCalled();
    expect(supabaseMock.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});
