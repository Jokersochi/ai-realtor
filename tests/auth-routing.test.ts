import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const createServerClientMock = vi.fn();
const getUserMock = vi.fn();
const exchangeCodeForSessionMock = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

const originalEnv = { ...process.env };

function request(url: string, init?: RequestInit) {
  return new NextRequest(url, init);
}

function locationPath(response: Response) {
  const location = response.headers.get("location");
  expect(location).not.toBeNull();
  return new URL(location!);
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  getUserMock.mockResolvedValue({ data: { user: null } });
  exchangeCodeForSessionMock.mockResolvedValue({ data: { session: { access_token: "token" } }, error: null });
  createServerClientMock.mockReturnValue({
    auth: {
      getUser: getUserMock,
      exchangeCodeForSession: exchangeCodeForSessionMock,
    },
  });
});

afterEach(() => {
  process.env = { ...originalEnv };
  vi.clearAllMocks();
});

describe("auth middleware routing", () => {
  it("skips Supabase lookup for public non-root requests without a session cookie", async () => {
    const { middleware } = await import("../apps/web/middleware");

    const response = await middleware(request("https://app.test/login"));

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(createServerClientMock).not.toHaveBeenCalled();
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated protected pages to login with the requested path", async () => {
    const { middleware } = await import("../apps/web/middleware");

    const response = await middleware(request("https://app.test/leads/lead-123"));
    const redirect = locationPath(response);

    expect(response.status).toBe(307);
    expect(redirect.pathname).toBe("/login");
    expect(redirect.searchParams.get("next")).toBe("/leads/lead-123");
    expect(createServerClientMock).toHaveBeenCalledOnce();
    expect(getUserMock).toHaveBeenCalledOnce();
  });

  it("redirects authenticated login requests to the dashboard", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const { middleware } = await import("../apps/web/middleware");

    const response = await middleware(request("https://app.test/login?next=/leads", {
      headers: { cookie: "sb-access-token=token" },
    }));
    const redirect = locationPath(response);

    expect(response.status).toBe(307);
    expect(redirect.pathname).toBe("/dashboard");
    expect(redirect.search).toBe("");
  });

  it("routes the app root by authentication state", async () => {
    const { middleware } = await import("../apps/web/middleware");

    const anonymousResponse = await middleware(request("https://app.test/"));
    expect(locationPath(anonymousResponse).pathname).toBe("/login");

    getUserMock.mockResolvedValue({ data: { user: { id: "owner-1" } } });
    const authenticatedResponse = await middleware(request("https://app.test/", {
      headers: { cookie: "sb-access-token=token" },
    }));

    expect(locationPath(authenticatedResponse).pathname).toBe("/dashboard");
  });
});

describe("auth callback route", () => {
  it("exchanges magic-link codes before redirecting to the requested page", async () => {
    const { GET } = await import("../apps/web/app/auth/callback/route");

    const response = await GET(request("https://app.test/auth/callback?code=magic-code&next=/viewings"));
    const redirect = locationPath(response);

    expect(response.status).toBe(307);
    expect(exchangeCodeForSessionMock).toHaveBeenCalledWith("magic-code");
    expect(redirect.pathname).toBe("/viewings");
  });

  it("waits for the magic-link session exchange before redirecting", async () => {
    const { GET } = await import("../apps/web/app/auth/callback/route");
    let resolveExchange: (() => void) | undefined;
    let settled = false;

    exchangeCodeForSessionMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveExchange = () => resolve({ data: { session: { access_token: "token" } }, error: null });
        }),
    );

    const responsePromise = GET(request("https://app.test/auth/callback?code=magic-code&next=/leads"));
    responsePromise.finally(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(exchangeCodeForSessionMock).toHaveBeenCalledWith("magic-code");
    expect(settled).toBe(false);

    resolveExchange?.();
    const response = await responsePromise;

    expect(settled).toBe(true);
    expect(locationPath(response).pathname).toBe("/leads");
  });

  it("does not create a Supabase client when callback code is missing", async () => {
    const { GET } = await import("../apps/web/app/auth/callback/route");

    const response = await GET(request("https://app.test/auth/callback"));
    const redirect = locationPath(response);

    expect(response.status).toBe(307);
    expect(redirect.pathname).toBe("/login");
    expect(redirect.searchParams.get("error")).toBe("no_code");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });
});
