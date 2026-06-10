import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as authCallback } from "@/app/auth/callback/route";
import { middleware } from "@/middleware";

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

const originalEnv = { ...process.env };
const mockedCreateServerClient = vi.mocked(createServerClient);

type ExchangeResult = { data: Record<string, never>; error: null };

function mockSupabaseUser(user: { id: string } | null) {
  const exchangeCodeForSession = vi.fn(async (): Promise<ExchangeResult> => ({ data: {}, error: null }));
  const getUser = vi.fn(async () => ({ data: { user }, error: null }));

  mockedCreateServerClient.mockReturnValue({
    auth: {
      exchangeCodeForSession,
      getUser,
    },
  } as unknown as ReturnType<typeof createServerClient>);

  return { exchangeCodeForSession, getUser };
}

function request(url: string) {
  return new NextRequest(url);
}

describe("auth routing", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetAllMocks();
  });

  it("redirects unauthenticated protected routes to login with the requested path", async () => {
    mockSupabaseUser(null);

    const response = await middleware(request("https://app.test/properties/prop_123"));
    const location = new URL(response.headers.get("location") ?? "");

    expect(location.origin).toBe("https://app.test");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/properties/prop_123");
  });

  it("does not create a Supabase client for public login requests without a session cookie", async () => {
    const response = await middleware(request("https://app.test/login"));

    expect(response.status).toBe(200);
    expect(mockedCreateServerClient).not.toHaveBeenCalled();
  });

  it("exchanges magic-link callback codes before redirecting to the next path", async () => {
    const { exchangeCodeForSession } = mockSupabaseUser({ id: "owner_123" });

    const response = await authCallback(request("https://app.test/auth/callback?code=magic-code&next=/viewings"));

    expect(exchangeCodeForSession).toHaveBeenCalledWith("magic-code");
    expect(response.headers.get("location")).toBe("https://app.test/viewings");
  });

  it("waits for magic-link session exchange before returning the redirect", async () => {
    let resolveExchange: (value: ExchangeResult) => void = () => {};
    const exchangePromise = new Promise<ExchangeResult>((resolve) => {
      resolveExchange = resolve;
    });
    const exchangeCodeForSession = vi.fn(() => exchangePromise);
    mockedCreateServerClient.mockReturnValue({
      auth: {
        exchangeCodeForSession,
        getUser: vi.fn(),
      },
    } as unknown as ReturnType<typeof createServerClient>);

    const callbackResult = authCallback(request("https://app.test/auth/callback?code=slow-code"));
    let returnedBeforeExchange = false;
    callbackResult.then(() => {
      returnedBeforeExchange = true;
    });

    await Promise.resolve();

    expect(returnedBeforeExchange).toBe(false);

    resolveExchange({ data: {}, error: null });
    const response = await callbackResult;

    expect(exchangeCodeForSession).toHaveBeenCalledWith("slow-code");
    expect(response.headers.get("location")).toBe("https://app.test/dashboard");
  });

  it("redirects callback requests without a code back to login without touching Supabase", async () => {
    const response = await authCallback(request("https://app.test/auth/callback?next=/viewings"));

    expect(response.headers.get("location")).toBe("https://app.test/login?error=no_code");
    expect(mockedCreateServerClient).not.toHaveBeenCalled();
  });
});
