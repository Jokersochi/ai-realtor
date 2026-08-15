import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createServerClient: vi.fn(),
  cookies: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

const originalEnv = { ...process.env };

function setConfiguredEnv() {
  process.env = {
    ...originalEnv,
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
    N8N_WEBHOOK_SECRET: "expected-secret",
    APP_ORIGIN: "https://app.test",
  };
}

function mockOwnerSession(user: { id: string; email?: string } | null) {
  const sb = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user },
        error: null,
      })),
    },
  };

  mocks.createServerClient.mockReturnValue(sb);
  return sb;
}

async function importSupabaseServer() {
  return import("../apps/web/lib/supabase-server");
}

describe("owner Supabase auth gate", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setConfiguredEnv();
    mocks.cookies.mockResolvedValue({ get: vi.fn(), set: vi.fn() });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("rejects authenticated users that are not the configured owner", async () => {
    process.env.SUPABASE_OWNER_USER_ID = "owner-user-id";
    mockOwnerSession({ id: "other-user-id", email: "other@example.test" });
    const { requireUser } = await importSupabaseServer();

    const result = await requireUser();

    expect(result.response?.status).toBe(403);
    await expect(result.response?.json()).resolves.toMatchObject({ error: "forbidden_owner" });
  });

  it("fails closed in production when the owner user id is missing", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.SUPABASE_OWNER_USER_ID;
    mockOwnerSession({ id: "owner-user-id", email: "owner@example.test" });
    const { requireUser } = await importSupabaseServer();

    const result = await requireUser();

    expect(result.response?.status).toBe(503);
    await expect(result.response?.json()).resolves.toMatchObject({ error: "owner_not_configured" });
  });

  it("accepts a valid automation secret without requiring an owner session", async () => {
    const serviceClient = { from: vi.fn() };
    mocks.createClient.mockReturnValue(serviceClient);
    const { requireUserOrAutomation } = await importSupabaseServer();

    const result = await requireUserOrAutomation(
      new NextRequest("https://app.test/api/leads/inbound", {
        method: "POST",
        headers: { "x-ai-realtor-secret": "expected-secret" },
      }),
    );

    expect(result).toMatchObject({ mode: "automation", sb: serviceClient });
    expect(mocks.createClient).toHaveBeenCalledWith("https://supabase.test", "service-role-key", {
      auth: { persistSession: false },
    });
    expect(mocks.createServerClient).not.toHaveBeenCalled();
  });

  it("rejects state-changing owner requests without an origin before auth lookup", async () => {
    const { requireUserForRequest } = await importSupabaseServer();

    const result = await requireUserForRequest(
      new NextRequest("https://app.test/api/properties", {
        method: "POST",
      }),
    );

    expect(result.response?.status).toBe(403);
    await expect(result.response?.json()).resolves.toMatchObject({ error: "missing_origin" });
    expect(mocks.createServerClient).not.toHaveBeenCalled();
  });
});
