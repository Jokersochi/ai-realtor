import { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET as authCallback } from "../apps/web/app/auth/callback/route";
import { middleware } from "../apps/web/middleware";

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

const originalEnv = { ...process.env };
const createServerClientMock = vi.mocked(createServerClient);

function configureSupabaseEnv() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
}

function request(path: string, cookie?: string) {
  const headers = new Headers();
  if (cookie) {
    headers.set("cookie", cookie);
  }

  return new NextRequest(`https://app.test${path}`, { headers });
}

function mockSupabaseUser(user: { id: string } | null) {
  const getUser = vi.fn(async () => ({ data: { user }, error: null }));
  const exchangeCodeForSession = vi.fn(async () => ({ data: null, error: null }));

  createServerClientMock.mockReturnValue({
    auth: {
      getUser,
      exchangeCodeForSession,
    },
  } as never);

  return { exchangeCodeForSession, getUser };
}

describe("auth middleware routing", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("does not call Supabase for public non-root routes without a session cookie", async () => {
    configureSupabaseEnv();

    const response = await middleware(request("/login"));

    expect(response.headers.get("location")).toBeNull();
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("redirects protected routes to login while preserving the requested path", async () => {
    configureSupabaseEnv();
    mockSupabaseUser(null);

    const response = await middleware(request("/leads/lead-1"));
    const location = new URL(response.headers.get("location")!);

    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/leads/lead-1");
  });

  it("redirects authenticated users away from the login page", async () => {
    configureSupabaseEnv();
    mockSupabaseUser({ id: "owner-1" });

    const response = await middleware(request("/login", "sb-access-token=token"));
    const location = new URL(response.headers.get("location")!);

    expect(location.pathname).toBe("/dashboard");
    expect(location.search).toBe("");
  });

  it("routes the root page based on the authenticated user state", async () => {
    configureSupabaseEnv();
    mockSupabaseUser({ id: "owner-1" });

    const authenticatedResponse = await middleware(request("/", "sb-access-token=token"));
    const authenticatedLocation = new URL(authenticatedResponse.headers.get("location")!);

    expect(authenticatedLocation.pathname).toBe("/dashboard");

    mockSupabaseUser(null);

    const anonymousResponse = await middleware(request("/"));
    const anonymousLocation = new URL(anonymousResponse.headers.get("location")!);

    expect(anonymousLocation.pathname).toBe("/login");
  });
});

describe("auth callback route", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("exchanges the magic-link code before redirecting to the requested path", async () => {
    configureSupabaseEnv();
    let resolveExchange: (() => void) | undefined;
    const exchangeCodeForSession = vi.fn(
      () =>
        new Promise<{ data: null; error: null }>((resolve) => {
          resolveExchange = () => resolve({ data: null, error: null });
        }),
    );

    createServerClientMock.mockReturnValue({
      auth: {
        exchangeCodeForSession,
      },
    } as never);

    let handlerReturned = false;
    const responsePromise = authCallback(request("/auth/callback?code=magic-code&next=/leads")).then((response) => {
      handlerReturned = true;
      return response;
    });

    await Promise.resolve();
    expect(handlerReturned).toBe(false);
    expect(exchangeCodeForSession).toHaveBeenCalledWith("magic-code");

    expect(resolveExchange).toBeDefined();
    resolveExchange?.();

    const response = await responsePromise;
    const location = new URL(response.headers.get("location")!);

    expect(location.pathname).toBe("/leads");
  });

  it("redirects callback requests without a code back to login", async () => {
    const response = await authCallback(request("/auth/callback"));
    const location = new URL(response.headers.get("location")!);

    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("no_code");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });
});
