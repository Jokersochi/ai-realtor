import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getClientIp, requireAutomationSecret, requireSameOrigin } from "@/lib/http";

const originalEnv = { ...process.env };

function request(secret?: string) {
  return new NextRequest("https://app.test/api/leads/inbound", {
    method: "POST",
    headers: secret ? { "x-ai-realtor-secret": secret } : {},
  });
}

describe("n8n webhook secret", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("allows requests with the matching automation secret", () => {
    process.env.N8N_WEBHOOK_SECRET = "expected-secret";

    expect(requireAutomationSecret(request("expected-secret"))).toBeNull();
  });

  it("rejects requests with a wrong automation secret", async () => {
    process.env.N8N_WEBHOOK_SECRET = "expected-secret";

    const response = requireAutomationSecret(request("wrong-secret"));

    expect(response?.status).toBe(403);
    await expect(response?.json()).resolves.toMatchObject({ error: "forbidden" });
  });

  it("fails closed when the automation secret is not configured", async () => {
    delete process.env.N8N_WEBHOOK_SECRET;
    delete process.env.ALLOW_UNAUTH_WEBHOOKS;

    const response = requireAutomationSecret(request());

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({ error: "automation_secret_not_configured" });
  });

  it("allows local webhook bypass only when explicitly enabled", () => {
    delete process.env.N8N_WEBHOOK_SECRET;
    process.env.ALLOW_UNAUTH_WEBHOOKS = "true";
    process.env.NODE_ENV = "test";

    expect(requireAutomationSecret(request())).toBeNull();
  });

  it("allows same-origin state-changing owner requests", () => {
    process.env.APP_ORIGIN = "https://app.test";

    const response = requireSameOrigin(new NextRequest("https://app.test/api/properties", {
      method: "POST",
      headers: { origin: "https://app.test" },
    }));

    expect(response).toBeNull();
  });

  it("rejects cross-origin state-changing owner requests", () => {
    process.env.APP_ORIGIN = "https://app.test";

    const response = requireSameOrigin(new NextRequest("https://app.test/api/properties", {
      method: "POST",
      headers: { origin: "https://evil.test" },
    }));

    expect(response?.status).toBe(403);
  });

  it("allows same-origin state-changing owner requests through the referer fallback", () => {
    process.env.APP_ORIGIN = "https://app.test";

    const response = requireSameOrigin(new NextRequest("https://app.test/api/properties", {
      method: "PATCH",
      headers: { referer: "https://app.test/owner/properties" },
    }));

    expect(response).toBeNull();
  });

  it("rejects state-changing owner requests with invalid or missing origin context", async () => {
    process.env.APP_ORIGIN = "https://app.test";

    const invalidReferer = requireSameOrigin(new NextRequest("https://app.test/api/properties", {
      method: "DELETE",
      headers: { referer: "not a url" },
    }));
    const missingOrigin = requireSameOrigin(new NextRequest("https://app.test/api/properties", {
      method: "POST",
    }));

    expect(invalidReferer?.status).toBe(403);
    await expect(invalidReferer?.json()).resolves.toMatchObject({ error: "forbidden_origin" });
    expect(missingOrigin?.status).toBe(403);
    await expect(missingOrigin?.json()).resolves.toMatchObject({ error: "missing_origin" });
  });

  it("does not require origin for safe methods", () => {
    const response = requireSameOrigin(new NextRequest("https://app.test/api/properties", { method: "GET" }));

    expect(response).toBeNull();
  });

  it("uses forwarded headers to derive the client IP for rate limit keys", () => {
    expect(getClientIp(new NextRequest("https://app.test/api/leads/inbound", {
      headers: { "x-forwarded-for": "203.0.113.10, 198.51.100.2" },
    }))).toBe("203.0.113.10");

    expect(getClientIp(new NextRequest("https://app.test/api/leads/inbound", {
      headers: { "x-real-ip": "198.51.100.9" },
    }))).toBe("198.51.100.9");

    expect(getClientIp(new NextRequest("https://app.test/api/leads/inbound"))).toBe("unknown");
  });
});
